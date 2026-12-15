// @ts-ignore Node test runner is available without shipping its type declarations.
import {test} from 'node:test';
// @ts-ignore Node built-in
import assert from 'node:assert/strict';
// @ts-ignore Node built-in
import {readFileSync} from 'node:fs';
// @ts-ignore Node built-in
import {stripTypeScriptTypes} from 'node:module';
import {bindGameWorkspace} from '../src/view/game-workspace.ts';
import {PinballSession, encodeSave, decodeSave} from '../src/model/pinball.ts';

function fixture(guest = true) {
  const user = guest ? 'tab-A' : 'member';
  const state = {
    subject: guest ? null : user as string | null,
    owner:user, identity:{public:{kind:guest ? 'anonymous' : 'registered',sub:user}},
    live:true, stores:[] as string[], versions:[] as (string|null)[],
    file:null as null | {version:string;status:string;data:Uint8Array},
  };
  const controller=new AbortController();
  const context={
    owner:user, storage:guest ? 'temporary' : undefined, valid:()=>state.live,
    name:(s:string)=>s,path:(s:string)=>s,
    files:{
      temporary:guest,
      async read(path:string) {
        if(!state.file)throw Error('File not found.');
        return state.file;
      },
      async write(path:string,data:Uint8Array,expected:string|null) {
        assert.equal(path,'/Tests/Trial.game.json');
        assert.equal(expected,state.file?.version ?? null);
        state.versions.push(expected);
        return state.file={version:'v'+state.versions.length,status:'ok',data};
      },
    },
  };
  const host={
    w:{launchContext:undefined as {owner:string;path:string}|undefined},
    signal:controller.signal,session:()=>state.identity,
    ui:{confirm:async()=>true},
    storage:{
      signedInSubject:()=>state.subject,workspaceOwner:()=>state.owner,
      workspaceMirrorContext:async()=>{state.stores.push('guest');return context;},
      mirrorFileContext:async()=>{state.stores.push('account');return context;},
      pickFolder:async()=>'/Tests',pickFile:async()=>'/Tests/Trial.game.json',
    },
  };
  const binding=()=>bindGameWorkspace(host,controller.signal);
  return {controller,host,state,context,binding};
}

test('a missing guest store or a mismatched launch owner never falls back to account Files',async()=>{
  const f=fixture();
  Reflect.deleteProperty(f.host.storage,'workspaceMirrorContext');
  await assert.rejects(f.binding().fileContext(),/unavailable/);
  f.host.w.launchContext={owner:'other',path:'/Private.game.json'};
  await assert.rejects(f.binding().fileContext(),/workspace changed/);
  assert.deepEqual(f.state.stores,[]);
});

test('retired, switched and mislabeled workspaces fail closed across an await',async()=>{
  for(const guest of [true,false]) {
    for(const change of [
      (x:ReturnType<typeof fixture>)=>{x.state.identity={...x.state.identity};},
      (x:ReturnType<typeof fixture>)=>{x.state.subject='other';},
      (x:ReturnType<typeof fixture>)=>{x.state.live=false;},
      (x:ReturnType<typeof fixture>)=>{x.controller.abort();},
      (x:ReturnType<typeof fixture>)=>{x.context.owner='other';},
      (x:ReturnType<typeof fixture>)=>{x.context.files.temporary=!guest;},
      (x:ReturnType<typeof fixture>)=>{x.context.storage=guest ? 'account':'temporary';},
    ]) {
      const f=fixture(guest);
      const pending=f.binding().fileContext();
      change(f);
      await assert.rejects(pending,/workspace changed/);
      assert.deepEqual(f.state.stores,[guest?'guest':'account']);
    }
  }
  const f=fixture();
  const bound=f.binding();
  f.state.owner='other';
  assert.equal(bound.valid(),false);
});

// Run the real view's picker, save and open closures against an in-memory Files
// context and actual physics snapshots. Leave Three.js rendering to browser QA.
const source:string=readFileSync(new URL('../src/view/desktop.ts',import.meta.url),'utf8');
const start=source.indexOf('async function chooseFolder()');
const end=source.indexOf('function pressFlipper(',start);
assert.ok(start>0 && end>start);
const actions=new Function('host','gameFiles','session','PinballSession','encodeSave','decodeSave',
  `"use strict";
   const {w,ui,signal}=host, owner=gameFiles.owner, path={value:'/Trial.game.json'};
   let busy=false, revision=0, savedPath=null, savedVersion=null, message='', heldFlippers={};
   const current=()=>session, valid=gameFiles.valid, tell=text=>{message=text;};
   const setBusy=v=>{busy=v;}, watch=()=>{}, sync=()=>{};
   ${stripTypeScriptTypes(source.slice(start,end))}
   return {chooseFolder,save,open,current,message:()=>message};`);

for(const guest of [true,false])test((guest?'guest':'member')+' saves, reopens paused and rejects external changes',async()=>{
  const f=fixture(guest), bound=f.binding();
  assert.equal(bound.saveLabel,guest?'Save to guest Files':'Save to My files');
  assert.equal(bound.openLabel,guest?'Open from guest Files':'Open from My files');
  const initial=new PinballSession();
  await initial.ready;
  const app=actions(f.host,bound,initial,PinballSession,encodeSave,decodeSave);
  try {
    await app.chooseFolder();
    await app.save();
    assert.deepEqual(f.state.versions,[null]);
    assert.match(app.message(),guest?/this tab.*Download.*Files/:/syncing with the server/);
    assert.equal(f.host.w.launchContext?.owner,f.state.owner);
    await app.open();
    assert.notEqual(app.current(),initial,app.message());
    assert.equal(app.current().paused,true);
    await app.save();
    assert.deepEqual(f.state.versions,[null,'v1']);
    f.state.file!.version='external';
    await app.save();
    assert.match(app.message(),/changed/);
    const previous=app.current();
    f.state.file!.status='conflict';
    await app.open();
    assert.match(app.message(),/conflict/);
    assert.equal(app.current(),previous);
    assert.deepEqual(f.state.versions,[null,'v1']);
    assert.deepEqual([...new Set(f.state.stores)],[guest?'guest':'account']);
  } finally {app.current().dispose();}
});
