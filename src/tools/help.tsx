import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { findHelp, HELP, placeOf, PLACES, topicOf, WORDS, type HelpId, type Word } from '../core/help'
import { GROUPS } from '../core/rules'
import { actions } from '../core/store'
import { Checked, RuleList, Rules } from './rules'

const ASK = 'wealth-help'
/** Opens help on one section, or on the whole screen when no section is given. */
export const askHelp = (id?: HelpId) => dispatchEvent(new CustomEvent(ASK, { detail: id }))

/** The small question mark beside a heading. */
export const Ask = ({ id }: { id: HelpId }) => <button type="button" class="ask" data-help={id} aria-label={`Help with ${topicOf(id).title}`} aria-haspopup="dialog" onClick={() => askHelp(id)}><span aria-hidden="true">?</span></button>
/** A section heading with its help. */
export const Title = ({ help, children }: { help: HelpId; children: ComponentChildren }) => <div class="titled"><h2>{children}</h2><Ask id={help} /></div>

const Meanings = ({ list }: { list: readonly Word[] }) => <dl>{list.map((w) => <div class="line" key={w}><dt><strong>{WORDS[w][0]}</strong></dt><dd>{WORDS[w][1]}</dd></div>)}</dl>

/** One panel for the whole app: a sheet from the bottom on a phone, and at the side on a computer. */
export function HelpPanel() {
  const box = useRef<HTMLDialogElement>(null), head = useRef<HTMLHeadingElement>(null)
  const [id, setId] = useState<HelpId>()
  const [here, setHere] = useState<HelpId[]>([])
  const [text, setText] = useState('')
  useEffect(() => {
    const ask = (e: Event) => {
      setId((e as CustomEvent<HelpId | undefined>).detail)
      setText('')
      // The question marks on the page say which sections it has now.
      setHere([...new Set([...document.querySelectorAll<HTMLElement>('main [data-help]')].map((b) => b.dataset.help as HelpId))])
      if (!box.current?.open) box.current?.showModal()
    }
    addEventListener(ASK, ask)
    return () => removeEventListener(ASK, ask)
  }, [])
  const show = (next?: HelpId) => { setId(next); box.current?.scrollTo(0, 0); head.current?.focus() }
  const close = () => box.current?.close()
  const t = id && topicOf(id), found = findHelp(text), elsewhere = !!id && !here.includes(id)
  const pick = (list: readonly HelpId[], where?: boolean) => <div>{list.map((x) => <button class="pick" key={x} onClick={() => show(x)}><strong>{topicOf(x).title}</strong>{where && <span class="mu sm">{placeOf(topicOf(x))}</span>}</button>)}</div>
  return (
    <dialog class="help" ref={box} aria-labelledby="help-title" onClick={(e) => { if (e.target === box.current) close() }}>
      <div class="stack inner">
        <div class="split middle-row"><h2 id="help-title" ref={head} tabIndex={-1}>{t ? t.title : 'Help'}</h2><button onClick={close}>Close</button></div>
        {t ? <>
          <p class="mu sm">{placeOf(t)}</p>
          <div><h3>{t.slider ? 'What it means' : 'What it shows'}</h3><p>{t.shows}</p></div>
          {t.worked && <div><h3>How it works</h3><p>{t.worked}</p></div>}
          {t.use && <div><h3>What you can do</h3><p>{t.use}</p></div>}
          {!!t.words?.length && <div><h3>Words used here</h3><Meanings list={t.words} /></div>}
          {!!t.rules?.length && <div><h3>The official rules</h3><Rules ids={t.rules} /><Checked /></div>}
          <div class="row">{elsewhere && <button class="main" onClick={() => { close(); actions.open(t.at[0], t.at[1], true) }}>Go to {placeOf(t).replace(' widgets', '')}</button>}<button onClick={() => show()}>All help</button></div>
        </> : <>
          <label>Search help<input type="search" value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder="Try taper, gifts or backup" /></label>
          {text.trim() ? <div aria-live="polite" class="stack">
            {found.words.length > 0 && <div><h3>Words</h3><Meanings list={found.words} /></div>}
            {found.topics.length > 0 && <div><h3>Sections</h3>{pick(found.topics, true)}</div>}
            {found.rules.length > 0 && <div><h3>Official rules</h3><Rules ids={found.rules} /></div>}
            {!found.words.length && !found.rules.length && !found.topics.length && <p>Nothing matches. Try one word, such as “dividend”.</p>}
          </div> : <>
            {here.length > 0 && <div><h3>On this screen</h3>{pick(here)}</div>}
            <div><h3>Everywhere else</h3>{PLACES.map(([tool, part, name]) => { const list = (Object.keys(HELP) as HelpId[]).filter((x) => { const { at } = topicOf(x); return at[0] === tool && (at[1] ?? '') === part && !here.includes(x) }); return list.length > 0 && <details key={name}><summary>{name}</summary>{pick(list)}</details> })}
              <details><summary>Every official rule the app uses</summary><RuleList groups={GROUPS} /><Checked /></details>
              <details><summary>What the words mean</summary><Meanings list={Object.keys(WORDS) as Word[]} /></details></div>
          </>}
        </>}
      </div>
    </dialog>
  )
}
