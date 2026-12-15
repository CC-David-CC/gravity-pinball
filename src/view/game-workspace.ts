interface Context {
  owner: string;
  storage?: string;
  valid(): boolean;
  files: {temporary?: boolean};
}
interface GameHost<T> {
  signal?: AbortSignal;
  session?(): unknown;
  w: {launchContext?: {owner: string}};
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
  const launchedBy = host.w.launchContext?.owner;
  const valid = () => !signal.aborted && !host.signal?.aborted && host.session?.() === session &&
    storage.signedInSubject() === subject && (launchedBy === undefined || launchedBy === owner) &&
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

  const location = temporary ? 'guest Files' : 'My files';
  return {
    owner, temporary, valid, fileContext,
    saveLabel: 'Save to ' + location,
    openLabel: 'Open from ' + location,
    guestHint: 'Guest files last only in this tab. Download from Files to keep a copy.',
    guestSaved: 'Saved in this tab. Download the file from Files to keep a copy.',
  };
}
