/**
 * Pure protocol helper for leading content-bearing slash commands
 * (`/<name> [content]`) implemented via DSH's `inputTriggers` service and
 * `CommandClaim` mechanism.
 *
 * Keeps zero React and zero host-package dependencies so consumers can
 * inline this subpath directly and pass their own session, context, attachment,
 * and icon types structurally.
 */

const COMMAND_NAME_RE = /^[a-z][a-z0-9-]*$/u

/** Minimal session projection passed to slash-command sources. */
export interface SlashCommandSession {
  readonly sessionId: string
}

/** Settled outcome returned by a claimed slash-command handler. */
export type SlashCommandOutcome =
  | { readonly kind: 'success'; readonly text?: string }
  | { readonly kind: 'error'; readonly text: string }

/** Structural view of DSH's `CommandClaim`. */
export interface SlashCommandClaim<Actx = unknown, Attachment = unknown> {
  readonly name: string
  readonly token: string
  readonly hint?: string
  readonly attachments?: boolean
  submit(
    args: string,
    actx: Actx,
    attachments: readonly Attachment[],
  ): Promise<SlashCommandOutcome>
}

/** Structural view of a menu candidate returned by `candidates`. */
export interface SlashCommandCandidate<Icon = unknown> {
  readonly name: string
  readonly label?: string
  readonly description?: string
  readonly icon?: Icon
  readonly hint?: string
}

/** Arguments delivered to a command's `submit` callback. */
export interface SlashCommandInvocation<
  Session extends SlashCommandSession = SlashCommandSession,
  Actx = unknown,
  Attachment = unknown,
> {
  readonly session: Session
  readonly args: string
  readonly actx: Actx
  readonly attachments: readonly Attachment[]
}

/** Declarative definition for one leading content-bearing slash command. */
export interface SlashCommandSpec<
  Session extends SlashCommandSession = SlashCommandSession,
  Actx = unknown,
  Attachment = unknown,
  Icon = unknown,
> {
  readonly name: string
  readonly icon?: Icon | (() => Icon | undefined)
  readonly label?: string | ((session: Session) => string | undefined)
  readonly description?: string | ((session: Session) => string | undefined)
  readonly hint?: string | ((session: Session) => string | undefined)
  readonly attachments?: boolean
  readonly available?: (session: Session) => boolean
  readonly refuseUnavailable?: (session: Session, commandName: string) => string | undefined
  readonly refuseAttachments?: (session: Session, token: string) => string
  submit(
    invocation: SlashCommandInvocation<Session, Actx, Attachment>,
  ): SlashCommandOutcome | Promise<SlashCommandOutcome>
}

/** Options for {@link createSlashCommandSource}. */
export interface CreateSlashCommandSourceOptions<
  Session extends SlashCommandSession = SlashCommandSession,
  Actx = unknown,
  Attachment = unknown,
  Icon = unknown,
> {
  readonly name: string
  readonly order?: number
  readonly showGroupTitle?: boolean
  readonly commands: readonly SlashCommandSpec<Session, Actx, Attachment, Icon>[]
  readonly refuseAttachments?: (session: Session, token: string) => string
}

/** Structural candidate request shape matching DSH `CandidateRequest`. */
export interface SlashCommandCandidateRequest {
  readonly query: string
  readonly position: 'leading' | 'inline'
  readonly signal?: AbortSignal
}

/** Structural pick payload shape matching DSH `InputTriggerPick`. */
export interface SlashCommandPick<Session extends SlashCommandSession = SlashCommandSession> {
  readonly candidate: { readonly name: string }
  readonly session: Session
  readonly position: 'leading' | 'inline'
}

/** Structural submit envelope shape matching DSH `SubmitEnvelope`. */
export interface SlashCommandSubmitEnvelope {
  readonly attachments: number
}

/** Structural `/` trigger source assignable to DSH's `InputTriggerSource`. */
export interface SlashCommandSource<
  Session extends SlashCommandSession = SlashCommandSession,
  Actx = unknown,
  Attachment = unknown,
  Icon = unknown,
> {
  readonly trigger: '/'
  readonly name: string
  readonly order?: number
  readonly showGroupTitle: boolean
  candidates(
    session: Session,
    req: SlashCommandCandidateRequest,
  ): Promise<readonly SlashCommandCandidate<Icon>[]>
  onPick(pick: SlashCommandPick<Session>): { readonly claim: SlashCommandClaim<Actx, Attachment> } | undefined
  matchSpace(
    session: Session,
    token: string,
  ): { readonly claim: SlashCommandClaim<Actx, Attachment> } | undefined
  matchEnter(
    session: Session,
    line: string,
    signal: AbortSignal,
    envelope: SlashCommandSubmitEnvelope,
  ): Promise<{ readonly claim: SlashCommandClaim<Actx, Attachment> } | undefined>
  matchClaim(
    session: Session,
    token: string,
    signal: AbortSignal,
  ): Promise<SlashCommandClaim<Actx, Attachment> | undefined>
}

/** Boundaries of a matched leading `/<name>` command token in plain text. */
export interface LeadingCommandMatch {
  readonly tokenStart: number
  readonly tokenEnd: number
  readonly prefixLength: number
  readonly body: string
}

/** Minimal draft shape accepted by {@link stripLeadingCommand}. */
export interface LeadingCommandDraft<
  Ref extends { readonly offset: number; readonly length: number } = { readonly offset: number; readonly length: number },
  Quote extends { readonly offset: number; readonly length: number } = { readonly offset: number; readonly length: number },
> {
  readonly text: string
  readonly references: readonly Ref[]
  readonly quotes?: readonly Quote[]
  readonly command?: { readonly token: string }
}

/** Semantic draft returned by {@link stripLeadingCommand}. */
export interface StrippedLeadingCommandDraft<
  Ref extends { readonly offset: number; readonly length: number } = { readonly offset: number; readonly length: number },
  Quote extends { readonly offset: number; readonly length: number } = { readonly offset: number; readonly length: number },
> {
  readonly text: string
  readonly references: readonly Ref[]
  readonly quotes?: readonly Quote[]
}

function resolveSessionValue<T, Session>(
  value: T | ((session: Session) => T | undefined) | undefined,
  session: Session,
): T | undefined {
  return typeof value === 'function' ? (value as (session: Session) => T | undefined)(session) : value
}

function resolveIconValue<Icon>(
  value: Icon | (() => Icon | undefined) | undefined,
): Icon | undefined {
  return typeof value === 'function' ? (value as () => Icon | undefined)() : value
}

function foldSearchText(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')
}

interface SearchScore {
  readonly tier: number
  readonly offset: number
}

function scoreField(raw: string | undefined, query: string): SearchScore | undefined {
  if (raw === undefined || raw === '') return undefined
  const text = foldSearchText(raw)
  if (text === query) return { tier: 0, offset: 0 }
  if (text.startsWith(query)) return { tier: 1, offset: 0 }
  const substringIndex = text.indexOf(query)
  if (substringIndex >= 0) return { tier: 2, offset: substringIndex }
  let cursor = 0
  let firstOffset = -1
  for (const ch of query) {
    const next = text.indexOf(ch, cursor)
    if (next < 0) return undefined
    if (firstOffset < 0) firstOffset = next
    cursor = next + ch.length
  }
  return { tier: 3, offset: Math.max(0, firstOffset) }
}

function betterScore(a: SearchScore | undefined, b: SearchScore | undefined): SearchScore | undefined {
  if (a === undefined) return b
  if (b === undefined) return a
  if (a.tier !== b.tier) return a.tier < b.tier ? a : b
  return a.offset <= b.offset ? a : b
}

function scoreCandidate<Icon>(row: SlashCommandCandidate<Icon>, query: string): SearchScore | undefined {
  return betterScore(scoreField(row.name, query), scoreField(row.label, query))
}

/**
 * Create a structural `/` input-trigger source for leading content-bearing
 * commands (`/<name> [content]`).
 *
 * Commands appear only at the leading position, match queries against `name`
 * and `label` only (never `description` or `hint`), enter `CommandClaim` mode
 * on menu pick / Space / draft restore, and handle exact leading tokens on
 * Enter while refusing unsupported attachments or unavailable invocations.
 */
export function createSlashCommandSource<
  Session extends SlashCommandSession = SlashCommandSession,
  Actx = unknown,
  Attachment = unknown,
  Icon = unknown,
>(
  options: CreateSlashCommandSourceOptions<Session, Actx, Attachment, Icon>,
): SlashCommandSource<Session, Actx, Attachment, Icon> {
  const byName = new Map<string, SlashCommandSpec<Session, Actx, Attachment, Icon>>()
  for (const cmd of options.commands) {
    if (!COMMAND_NAME_RE.test(cmd.name)) {
      throw new Error(`Invalid slash command name: "${cmd.name}"`)
    }
    if (byName.has(cmd.name)) {
      throw new Error(`Duplicate slash command name: "${cmd.name}"`)
    }
    byName.set(cmd.name, cmd)
  }

  const buildClaim = (
    cmd: SlashCommandSpec<Session, Actx, Attachment, Icon>,
    session: Session,
  ): SlashCommandClaim<Actx, Attachment> => {
    const hint = resolveSessionValue(cmd.hint, session)
    return {
      name: cmd.name,
      token: `/${cmd.name} `,
      ...(hint === undefined ? {} : { hint }),
      ...(cmd.attachments === true ? { attachments: true } : {}),
      async submit(args, actx, attachments) {
        return await cmd.submit({ session, args, actx, attachments })
      },
    }
  }

  const resolveClaimForToken = (
    session: Session,
    token: string,
  ): SlashCommandClaim<Actx, Attachment> | undefined => {
    if (!token.startsWith('/')) return undefined
    const cmd = byName.get(token.slice(1))
    if (cmd === undefined || cmd.available?.(session) === false) return undefined
    return buildClaim(cmd, session)
  }

  return {
    trigger: '/',
    name: options.name,
    ...(options.order === undefined ? {} : { order: options.order }),
    showGroupTitle: options.showGroupTitle ?? false,
    async candidates(session, req) {
      if (req.position !== 'leading' || req.signal?.aborted) return []
      const rows: SlashCommandCandidate<Icon>[] = []
      for (const cmd of options.commands) {
        if (cmd.available?.(session) === false) continue
        const label = resolveSessionValue(cmd.label, session)
        const description = resolveSessionValue(cmd.description, session)
        const icon = resolveIconValue(cmd.icon)
        const hint = resolveSessionValue(cmd.hint, session)
        rows.push({
          name: cmd.name,
          ...(label === undefined ? {} : { label }),
          ...(description === undefined ? {} : { description }),
          ...(icon === undefined ? {} : { icon }),
          ...(hint === undefined ? {} : { hint }),
        })
      }
      const query = foldSearchText(req.query)
      if (query === '') return rows
      return rows
        .map((row, index) => ({ row, index, score: scoreCandidate(row, query) }))
        .filter((entry): entry is { row: SlashCommandCandidate<Icon>; index: number; score: SearchScore } =>
          entry.score !== undefined)
        .sort((a, b) => a.score.tier - b.score.tier || a.score.offset - b.score.offset || a.index - b.index)
        .map(entry => entry.row)
    },
    onPick(pick) {
      if (pick.position !== 'leading') return undefined
      const cmd = byName.get(pick.candidate.name)
      if (cmd === undefined || cmd.available?.(pick.session) === false) return undefined
      return { claim: buildClaim(cmd, pick.session) }
    },
    matchSpace(session, token) {
      const claim = resolveClaimForToken(session, token)
      return claim === undefined ? undefined : { claim }
    },
    async matchClaim(session, token, signal) {
      signal.throwIfAborted()
      return resolveClaimForToken(session, token)
    },
    async matchEnter(session, line, signal, envelope) {
      const trimmed = line.trimStart()
      if (!trimmed.startsWith('/')) return undefined
      const ws = trimmed.search(/\s/u)
      const token = ws === -1 ? trimmed : trimmed.slice(0, ws)
      const cmd = byName.get(token.slice(1))
      if (cmd === undefined) return undefined
      signal.throwIfAborted()
      if (cmd.available?.(session) === false) {
        const reason = cmd.refuseUnavailable?.(session, cmd.name)
        if (reason !== undefined) throw new Error(reason)
        return undefined
      }
      if (envelope.attachments > 0 && cmd.attachments !== true) {
        throw new Error(
          cmd.refuseAttachments?.(session, token)
          ?? options.refuseAttachments?.(session, token)
          ?? `${token} does not accept attachments`,
        )
      }
      return { claim: buildClaim(cmd, session) }
    },
  }
}

/**
 * Match a leading `/<commandName>` token followed by end-of-string or
 * whitespace, consuming at most one separator unit (`\r\n` or one whitespace
 * character) after the token so further body indentation stays intact.
 */
export function matchLeadingCommand(
  text: string,
  commandName: string,
): LeadingCommandMatch | undefined {
  if (commandName === '') return undefined
  const tokenStart = text.search(/\S/u)
  if (tokenStart < 0) return undefined
  const token = `/${commandName}`
  if (!text.startsWith(token, tokenStart)) return undefined
  const tokenEnd = tokenStart + token.length
  if (tokenEnd < text.length && !/\s/u.test(text.charAt(tokenEnd))) return undefined
  const separatorLength = tokenEnd < text.length
    ? (text.startsWith('\r\n', tokenEnd) ? 2 : 1)
    : 0
  const prefixLength = tokenEnd + separatorLength
  return {
    tokenStart,
    tokenEnd,
    prefixLength,
    body: text.slice(prefixLength),
  }
}

/**
 * Remove a leading `/<commandName>` token and one separator unit from a
 * semantic draft, shifting all reference and quote offsets accordingly.
 *
 * Returns `undefined` when the command does not match, when the draft carries a
 * different command chip, or when any reference or quote starts inside the
 * removed prefix.
 */
export function stripLeadingCommand<
  Ref extends { readonly offset: number; readonly length: number },
  Quote extends { readonly offset: number; readonly length: number } = { readonly offset: number; readonly length: number },
>(
  draft: LeadingCommandDraft<Ref, Quote>,
  commandName: string,
): StrippedLeadingCommandDraft<Ref, Quote> | undefined {
  const match = matchLeadingCommand(draft.text, commandName)
  if (match === undefined) return undefined
  if (draft.command !== undefined && draft.command.token.trimEnd() !== `/${commandName}`) {
    return undefined
  }
  if (draft.references.some(ref => ref.offset < match.prefixLength)) return undefined
  if (draft.quotes?.some(quote => quote.offset < match.prefixLength)) return undefined
  const shift = <T extends { readonly offset: number }>(span: T): T => ({
    ...span,
    offset: span.offset - match.prefixLength,
  })
  return {
    text: match.body,
    references: draft.references.map(shift),
    ...(draft.quotes === undefined ? {} : { quotes: draft.quotes.map(shift) }),
  }
}
