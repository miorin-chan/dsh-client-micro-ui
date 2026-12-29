import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createSlashCommandSource,
  matchLeadingCommand,
  stripLeadingCommand,
} from '../dist/slash-command.js'

const session = { sessionId: 'session-1' }

test('validates command names and rejects duplicates', () => {
  for (const invalid of ['', '/sideby-note', 'Note', '1cmd', 'a_b', 'a b', '-note']) {
    assert.throws(
      () => createSlashCommandSource({
        name: 'demo',
        commands: [{ name: invalid, submit: () => ({ kind: 'success' }) }],
      }),
      /Invalid slash command name/,
    )
  }
  assert.throws(
    () => createSlashCommandSource({
      name: 'demo',
      commands: [
        { name: 'sideby-note', submit: () => ({ kind: 'success' }) },
        { name: 'sideby-note', submit: () => ({ kind: 'success' }) },
      ],
    }),
    /Duplicate slash command name/,
  )
})

test('lists leading candidates dynamically and ranks search by name and label only', async () => {
  let label = '切换智能体预设'
  let available = true
  const icon = { name: 'preset' }
  const source = createSlashCommandSource({
    name: 'demo',
    order: 5,
    commands: [
      {
        name: 'agent-preset-switch',
        label: () => label,
        description: () => '不应被说明词模型命中',
        hint: () => '参数提示也不应被命中',
        icon: () => icon,
        available: () => available,
        submit: () => ({ kind: 'success' }),
      },
      {
        name: 'sideby-note',
        label: '记至边记部',
        description: '保存待续便笺',
        hint: '输入内容',
        submit: () => ({ kind: 'success' }),
      },
      {
        name: 'summarize-note',
        label: '总结至边记部',
        description: '让模型总结会话',
        submit: () => ({ kind: 'success' }),
      },
    ],
  })

  assert.equal(source.trigger, '/')
  assert.equal(source.order, 5)
  assert.equal(source.showGroupTitle, false)

  assert.deepEqual(await source.candidates(session, { query: '', position: 'inline' }), [])
  const aborted = new AbortController()
  aborted.abort()
  assert.deepEqual(await source.candidates(session, { query: '', position: 'leading', signal: aborted.signal }), [])

  const initial = await source.candidates(session, { query: '', position: 'leading' })
  assert.deepEqual(initial.map(item => item.name), ['agent-preset-switch', 'sideby-note', 'summarize-note'])
  assert.equal(initial[0]?.label, '切换智能体预设')
  assert.equal(initial[0]?.icon, icon)
  assert.equal(initial[1]?.hint, '输入内容')
  assert.equal('hint' in initial[2]!, false)

  // Description and hint words must not match.
  assert.deepEqual(await source.candidates(session, { query: '模型', position: 'leading' }), [])
  assert.deepEqual(await source.candidates(session, { query: '参数提示', position: 'leading' }), [])

  // Subsequence matching across localized label and exact > prefix > substring > subsequence ranking.
  assert.deepEqual(
    (await source.candidates(session, { query: '切换预设', position: 'leading' })).map(item => item.name),
    ['agent-preset-switch'],
  )
  assert.deepEqual(
    (await source.candidates(session, { query: 'SIDEBY-NOTE', position: 'leading' })).map(item => item.name),
    ['sideby-note'],
  )
  assert.deepEqual(
    (await source.candidates(session, { query: 'note', position: 'leading' })).map(item => item.name),
    ['sideby-note', 'summarize-note'],
  )

  // Dynamic label and availability updates are read on each query.
  label = 'Switch preset'
  assert.deepEqual(
    (await source.candidates(session, { query: 'Switch', position: 'leading' })).map(item => item.name),
    ['agent-preset-switch'],
  )
  available = false
  assert.deepEqual(
    (await source.candidates(session, { query: '', position: 'leading' })).map(item => item.name),
    ['sideby-note', 'summarize-note'],
  )

  // Exact match beats prefix beats substring beats subsequence.
  const ranked = createSlashCommandSource({
    name: 'rank',
    commands: [
      { name: 'x-a-b-c', submit: () => ({ kind: 'success' }) },
      { name: 'xabc', submit: () => ({ kind: 'success' }) },
      { name: 'abc-more', submit: () => ({ kind: 'success' }) },
      { name: 'abc', submit: () => ({ kind: 'success' }) },
    ],
  })
  assert.deepEqual(
    (await ranked.candidates(session, { query: 'abc', position: 'leading' })).map(item => item.name),
    ['abc', 'abc-more', 'xabc', 'x-a-b-c'],
  )
})

test('handles onPick, matchSpace, matchClaim, and matchEnter including refusals and aborts', async () => {
  const calls: Array<{ args: string; attachments: readonly string[] }> = []
  let available = true
  const source = createSlashCommandSource<typeof session, { readonly id: string }, string>({
    name: 'demo',
    refuseAttachments: (_session, token) => `${token} no files`,
    commands: [
      {
        name: 'sideby-note',
        hint: 'Write a note',
        available: () => available,
        refuseUnavailable: () => 'busy right now',
        submit: ({ args, actx, attachments }) => {
          assert.equal(actx.id, 'actx-1')
          calls.push({ args, attachments })
          return { kind: 'success', text: 'saved' }
        },
      },
      {
        name: 'closing-note',
        attachments: true,
        submit: ({ args, attachments }) => {
          calls.push({ args, attachments })
          return { kind: 'success' }
        },
      },
      {
        name: 'silent-unavailable',
        available: () => false,
        submit: () => ({ kind: 'success' }),
      },
    ],
  })

  // onPick only claims leading picks for available commands.
  assert.equal(source.onPick({ candidate: { name: 'sideby-note' }, session, position: 'inline' }), undefined)
  assert.equal(source.onPick({ candidate: { name: 'unknown' }, session, position: 'leading' }), undefined)
  const picked = source.onPick({ candidate: { name: 'sideby-note' }, session, position: 'leading' })
  assert.equal(picked?.claim.token, '/sideby-note ')
  assert.equal(picked?.claim.hint, 'Write a note')
  assert.equal('attachments' in picked!.claim, false)

  // matchSpace and matchClaim resolve exact tokens only.
  assert.equal(source.matchSpace(session, '/sideby-notes'), undefined)
  assert.equal(source.matchSpace(session, '/sideby-note')?.claim.token, '/sideby-note ')
  const restored = await source.matchClaim(session, '/closing-note', new AbortController().signal)
  assert.equal(restored?.token, '/closing-note ')
  assert.equal(restored?.attachments, true)
  const aborted = new AbortController()
  aborted.abort(new Error('cancelled'))
  await assert.rejects(source.matchClaim(session, '/closing-note', aborted.signal), /cancelled/)

  // matchEnter distinguishes exact command, unknown prefix, attachments, and unavailable state.
  assert.equal(await source.matchEnter(session, 'hello /sideby-note', new AbortController().signal, { attachments: 0 }), undefined)
  assert.equal(await source.matchEnter(session, '/sideby-notes hi', new AbortController().signal, { attachments: 0 }), undefined)
  assert.equal(await source.matchEnter(session, '/silent-unavailable', new AbortController().signal, { attachments: 0 }), undefined)
  await assert.rejects(
    source.matchEnter(session, '/sideby-note hi', new AbortController().signal, { attachments: 1 }),
    /\/sideby-note no files/,
  )
  const withAttachment = await source.matchEnter(session, '/closing-note hi', new AbortController().signal, { attachments: 1 })
  assert.ok(withAttachment)
  const outcome = await withAttachment.claim.submit('hi', { id: 'actx-1' }, ['file-1'])
  assert.deepEqual(outcome, { kind: 'success' })
  assert.deepEqual(calls, [{ args: 'hi', attachments: ['file-1'] }])

  const direct = await source.matchEnter(session, '  /sideby-note hello', new AbortController().signal, { attachments: 0 })
  assert.deepEqual(await direct!.claim.submit('hello', { id: 'actx-1' }, []), { kind: 'success', text: 'saved' })
  assert.deepEqual(calls.at(-1), { args: 'hello', attachments: [] })

  available = false
  assert.equal(source.onPick({ candidate: { name: 'sideby-note' }, session, position: 'leading' }), undefined)
  assert.equal(source.matchSpace(session, '/sideby-note'), undefined)
  assert.equal(await source.matchClaim(session, '/sideby-note', new AbortController().signal), undefined)
  await assert.rejects(
    source.matchEnter(session, '/sideby-note hello', new AbortController().signal, { attachments: 0 }),
    /busy right now/,
  )
})

test('matchLeadingCommand and stripLeadingCommand preserve indentation and shift spans', () => {
  assert.deepEqual(matchLeadingCommand('/closing-note', 'closing-note'), {
    tokenStart: 0,
    tokenEnd: 13,
    prefixLength: 13,
    body: '',
  })
  assert.deepEqual(matchLeadingCommand('  /closing-note  indented', 'closing-note'), {
    tokenStart: 2,
    tokenEnd: 15,
    prefixLength: 16,
    body: ' indented',
  })
  assert.deepEqual(matchLeadingCommand('/closing-note\r\nline 2', 'closing-note'), {
    tokenStart: 0,
    tokenEnd: 13,
    prefixLength: 15,
    body: 'line 2',
  })
  assert.equal(matchLeadingCommand('/closing-notes hi', 'closing-note'), undefined)
  assert.equal(matchLeadingCommand('text /closing-note', 'closing-note'), undefined)
  assert.equal(matchLeadingCommand('/closing-note hi', ''), undefined)

  const quote = '> quoted'
  const stripped = stripLeadingCommand({
    text: ' /closing-note @a.md > quoted',
    command: { token: '/closing-note ' },
    references: [{ offset: 15, length: 5, ref: 'a.md' }],
    quotes: [{ offset: 21, length: quote.length, text: 'quoted' }],
  }, 'closing-note')
  assert.deepEqual(stripped, {
    text: '@a.md > quoted',
    references: [{ offset: 0, length: 5, ref: 'a.md' }],
    quotes: [{ offset: 6, length: quote.length, text: 'quoted' }],
  })

  // Foreign command chip or overlapping span must be rejected.
  assert.equal(stripLeadingCommand({
    text: '/closing-note hi',
    command: { token: '/other ' },
    references: [],
  }, 'closing-note'), undefined)
  assert.equal(stripLeadingCommand({
    text: '/closing-note hi',
    references: [{ offset: 13, length: 2 }],
  }, 'closing-note'), undefined)
  assert.equal(stripLeadingCommand({
    text: '/closing-note hi',
    references: [],
    quotes: [{ offset: 10, length: 4 }],
  }, 'closing-note'), undefined)
})
