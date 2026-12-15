export interface GameLaunch {
  version: 1;
  storage: 'mirror' | 'temporary';
  owner: string;
  path: string;
  sha256?: string;
}
interface Revision {version: string; status: string; sha256?: string}
interface Context {
  owner: string;
  storage?: string;
  valid(): boolean;
  files: {
    temporary?: boolean;
    read(path: string): Promise<Revision & {data: Uint8Array}>;
    stat?(path: string): Promise<Revision>;
  };
}
interface GameHost<T> {
  signal?: AbortSignal;
  session?(): unknown;
  w: {launchContext?: GameLaunch; ownerSub?: string};
  storage: {
    signedInSubject(): string | null;
    workspaceOwner?(): string | null;
    workspaceMirrorContext?(): Promise<T>;
    mirrorFileContext(): Promise<T>;
  };
}

// A picker, confirmation or file read can outlive the session that opened it.
// Never retry an anonymous request against a newly available account mirror.
export function bindGameWorkspace<T extends Context>(host: GameHost<T>, signal: AbortSignal) {
  const {storage} = host;
  const session = host.session?.() as {public?: {kind?: string; sub?: string}} | undefined;
  const subject = storage.signedInSubject();
  const temporary = !subject && session?.public?.kind === 'anonymous';
  const owner = subject || (temporary && session.public?.sub) || '';
  const store = temporary ? 'temporary' : 'mirror';
  const initial = host.w.launchContext;
  const launch = initial && Object.freeze({...initial});
  // Older signed layouts have no selected digest. Temporary Files always supply one.
  const allowed = !launch || (launch.version === 1 && launch.storage === store &&
    launch.owner === owner && !!owner && typeof launch.path === 'string' &&
    launch.path.startsWith('/') && launch.path.length <= 2048 &&
    launch.path.slice(1).split('/').every(part => part && part !== '.' && part !== '..' && !/[\\\0]/.test(part)) &&
    ((!temporary && launch.sha256 === undefined) ||
     (typeof launch.sha256 === 'string' && /^[a-f0-9]{64}$/.test(launch.sha256))));
  const valid = () => !signal.aborted && !host.signal?.aborted && host.session?.() === session &&
    storage.signedInSubject() === subject && allowed && (!host.w.ownerSub || host.w.ownerSub === owner) &&
    (!temporary || (session.public?.kind === 'anonymous' && session.public.sub === owner &&
      storage.workspaceOwner?.() === owner));

  async function fileContext(): Promise<T> {
    const changed = 'The workspace changed. Reopen this game.';
    if (!valid()) throw Error(changed);
    if (!owner || (temporary && !storage.workspaceMirrorContext)) throw Error('Files are unavailable in this session.');
    const context = temporary ? await storage.workspaceMirrorContext!() : await storage.mirrorFileContext();
    if (!valid() || !context.valid() || context.owner !== owner ||
        (temporary ? context.storage !== 'temporary' || context.files.temporary !== true
                   : context.storage === 'temporary' || context.files.temporary)) throw Error(changed);
    return context;
  }

  async function checkpoint(path: string, data: Uint8Array): Promise<GameLaunch> {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)));
    const sha256 = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    return Object.freeze({version: 1, storage: store, path, owner, sha256});
  }

  async function readCheckpoint(context: T, target: string, selected?: GameLaunch) {
    const changed = 'The checkpoint changed. Open it again from Files.';
    const check = () => {
      if (!valid() || !context.valid() || context.owner !== owner ||
          !!context.files.temporary !== temporary ||
          (context.storage === 'temporary') !== temporary) throw Error('The workspace changed. Reopen this game.');
      if (selected && (selected !== launch || selected.path !== target || host.w.launchContext !== initial ||
          initial?.owner !== owner || initial.storage !== store || initial.version !== 1 ||
          initial.path !== target || initial.sha256 !== selected.sha256)) throw Error(changed);
    };
    check();
    const file = await context.files.read(target);
    check();
    if (file.status === 'conflict') throw Error('Resolve the file conflict in Files first.');
    if (file.data.byteLength > 32 * 1024 * 1024) throw Error('Checkpoint is too large.');
    const {version, sha256} = file;
    const data = new Uint8Array(file.data);
    const binding = await checkpoint(target, data);
    check();
    if ((sha256 !== undefined && sha256 !== binding.sha256) ||
        (selected?.sha256 !== undefined && selected.sha256 !== binding.sha256)) throw Error(changed);

    // Physics restore yields. Check again before disposing the current session.
    async function verify() {
      check();
      const latest = context.files.stat ? await context.files.stat(target) : await context.files.read(target);
      check();
      if (latest.version !== version || latest.status === 'conflict' ||
          (latest.sha256 !== undefined && latest.sha256 !== binding.sha256)) throw Error(changed);
    }
    return {data, version, binding, verify};
  }

  const location = temporary ? 'guest Files' : 'My files';
  return {
    owner, temporary, valid, fileContext, launch, checkpoint, readCheckpoint,
    saveLabel: 'Save to ' + location,
    openLabel: 'Open from ' + location,
    guestHint: 'Guest files last only in this tab. Download from Files to keep a copy.',
    guestSaved: 'Saved in this tab. Download the file from Files to keep a copy.',
  };
}
