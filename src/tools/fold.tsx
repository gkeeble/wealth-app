import type { ComponentChildren } from 'preact'
import { useId, useState } from 'preact/hooks'
import type { HelpId } from '../core/help'
import { Ask } from './help'

const SAYS = { plan: 'Changes this plan', every: 'Changes every plan', here: 'Only this section', screen: 'Only this screen' }
/** Says how far a change reaches. Every section in Planning and Tax with something to change has one. */
export const Reach = ({ to }: { to: keyof typeof SAYS }) => <span class={`tag reach ${to}`}>{SAYS[to]}</span>

/** A section that stays closed until it is wanted, with a line that says what it holds. */
export function Fold({ help, title, says, reach, start = false, children }: { /** Open from the start, when a link asks for it. */ start?: boolean; help: HelpId; title: string; says: string; reach?: keyof typeof SAYS; children: ComponentChildren }) {
  const [open, setOpen] = useState(start), id = useId()
  return (
    <section class="card group fold"><div class="bar-row"><button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <span class="says"><span class="row"><h2>{title}</h2>{reach && <Reach to={reach} />}</span><span class="mu sm">{says}</span></span><Turn /></button><Ask id={help} /></div>
      <div id={id} class="stack" hidden={!open}>{open && children}</div></section>
  )
}

export const Turn = () => <svg class="turn" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
