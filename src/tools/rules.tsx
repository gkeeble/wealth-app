import { showDay, today } from '../core/format'
import { RULEBOOK, rulesDue, rulesIn, type RuleGroup, type RuleId } from '../core/rules'
import { RULES } from '../core/tax'

/** When the rules were checked, and a warning once a new tax year has started. */
export const Checked = () => rulesDue(today()) ? <p class="note warn">These rules were last checked on {showDay(RULES.checked)}. A new tax year has started, so they are due a check.</p> : <p class="mu sm">Rules checked on {showDay(RULES.checked)}, for 2027/28 in England.</p>

/** Rules in words, each with a link to the page it came from. */
const Rows = ({ list }: { list: readonly { rule: string; link: string }[] }) => <ul class="rules">{list.map((r) => <li key={r.rule}>{r.rule} <a href={r.link} target="_blank" rel="noreferrer" aria-label={`Source: ${r.rule}`}>{new URL(r.link).hostname === 'www.gov.uk' ? 'GOV.UK' : 'FSCS'}</a></li>)}</ul>
export const RuleList = ({ groups }: { groups: readonly RuleGroup[] }) => <>{groups.map((g) => <details key={g}><summary>{g}</summary><Rows list={rulesIn(g)} /></details>)}</>
export const Rules = ({ ids }: { ids: readonly RuleId[] }) => <Rows list={ids.map((id) => RULEBOOK[id])} />
