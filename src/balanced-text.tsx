import type { ReactElement } from 'react'
import { scriptRuns } from './script-runs.js'

export interface BalancedTextProps {
  readonly text: string
}

/** Render text split into `<span data-script="...">` runs for cross-script optical balancing. */
export function BalancedText({ text }: BalancedTextProps): ReactElement {
  return (
    <>
      {scriptRuns(text).map((run, index) => (
        <span key={index} data-script={run.script}>{run.text}</span>
      ))}
    </>
  )
}
