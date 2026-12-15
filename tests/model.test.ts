import {afterEach,describe,expect,it} from "./test-shim.ts";
import {PinballSession,decodeSave,encodeSave,TARGET_COOLDOWN_TICKS} from "../src/model/pinball.ts";

const sessions:PinballSession[]=[];
async function session(){const value=new PinballSession();sessions.push(value);await value.ready;return value}
afterEach(()=>{for(const value of sessions.splice(0))value.dispose()});

describe("Gravity Pinball rules",()=>{
 it("launches one ball and keeps paused input neutral",async()=>{
  const game=await session();game.start();game.setFlipper("left",true);game.setPlungerHeld(true);
  for(let i=0;i<12;i++)game.step();game.setPlungerHeld(false);game.setFlipper("left",false);
  for(let i=0;i<20;i++)game.step();expect(game.ballView().y).toBeGreaterThan(-3);
  game.pause();const before=game.snapshot();game.setFlipper("left",true);expect(game.snapshot().tick).toBe(before.tick);
 });

 it("scores a target once per cooldown and opens the bonus",async()=>{
  const game=await session();game.start();const targets=game.targetPositions();
  game.setBallPositionForTest(...targets[0]);game.step();expect(game.score).toBe(100);expect(game.targetsLit[0]).toBe(true);
  game.setBallPositionForTest(0,0);game.step();game.setBallPositionForTest(...targets[0]);game.step();expect(game.score).toBe(100);expect(game.targetCooldowns[0]).toBeGreaterThan(0);
  for(let i=0;i<TARGET_COOLDOWN_TICKS+1;i++)game.step();
  game.setBallPositionForTest(...targets[1]);game.step();game.setBallPositionForTest(...targets[2]);game.step();
  expect(game.score).toBe(800);expect(game.bonusSequences).toBe(1);expect(game.targetsLit).toEqual([false,false,false]);
 });

 it("drains and replaces balls without score, then ends after three",async()=>{
  const game=await session();game.start();
  for(let ball=3;ball>0;ball--){game.setBallPositionForTest(0,-4.5);game.step();expect(game.ballsRemaining).toBe(ball-1)}
  expect(game.gameOver).toBe(true);expect(game.paused).toBe(true);expect(game.score).toBe(0);
 });

 it("limits nudges",async()=>{const game=await session();game.start();for(let i=0;i<3;i++)expect(game.nudge()).toBe(true);expect(game.nudge()).toBe(false)});

 it("round-trips a paused physics checkpoint",async()=>{
  const game=await session();game.start();game.setBallPositionForTest(-.5,1.2,.4,.2);game.step();game.pause();
  const text=encodeSave(game),{payload}=decodeSave(text),restored=new PinballSession(payload);sessions.push(restored);await restored.ready;
  expect(restored.paused).toBe(true);expect(restored.score).toBe(game.score);expect(restored.ballsRemaining).toBe(game.ballsRemaining);
  expect(restored.snapshot().tick).toBe(game.snapshot().tick);
 });

 it("rejects malformed and mismatched saves",()=>{
  expect(()=>decodeSave("{bad")).toThrow(/valid JSON/);
  expect(()=>decodeSave(JSON.stringify({format:"ksu.game.save",schemaVersion:1,appId:"gravity-pinball",kind:"physics-checkpoint",contentVersion:"1",payload:{}}))).toThrow(/invalid/);
 });
});

describe("Gravity Pinball restart",()=>{
 it("rebuilds the board with fresh physics handles after play",async()=>{
  const game=await session();
  const initial=game.ballView();
  for(let run=0;run<3;run++){
   game.start();
   game.setFlipper("left",true);
   game.setPlungerHeld(true);
   for(let i=0;i<12;i++)game.step();
   game.restart();
   expect(game.paused).toBe(true);
   expect(game.ballView()).toEqual(initial);
   expect(game.tick).toBe(0);
   expect(game.ballsRemaining).toBe(3);
   expect(game.score).toBe(0);
   expect(game.plungerPower).toBe(0);
   expect(decodeSave(encodeSave(game)).payload.tick).toBe(0);
  }
 });
});
