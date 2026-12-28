import type { ReactNode } from 'react';

import { boardTokens } from './board-tokens';

import styles from './create-note-board.module.css';

const SEGMENTS = ['Essay', 'Summary', 'Outline'];
const DOC_PARAGRAPHS = [
  'Start with songs you already love, a few chords at a time, and practice 15 to 20 minutes daily.',
  'Add a free app or a teacher. Early habits are hard to spot on your own.',
  'Learn scales and strumming inside the songs, where they matter right away.',
  'Expect sore fingertips for the first few weeks. Both fade.',
];

function Phone({ caption, children }: { caption: ReactNode; children: ReactNode }) {
  return (
    <figure>
      <div className={styles.phone}>
        <div className={styles.island} />
        <div className={styles.status}>21:49</div>
        {children}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function ChatBackdrop({ lines = [] }: { lines?: readonly string[] }) {
  return (
    <div className={styles.chat}>
      <div className={styles.u} />
      {lines.map((line) => (
        <div key={line} className={styles.a}>
          {line}
        </div>
      ))}
    </div>
  );
}

function Segmented({ active }: { active: number }) {
  return (
    <div className={styles.seg}>
      {SEGMENTS.map((label, index) => (
        <span key={label} className={index === active ? styles.on : undefined}>
          {label}
        </span>
      ))}
    </div>
  );
}

function Sheet({
  full = false,
  className,
  children,
}: {
  full?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={[styles.sheet, full ? styles.full : null, className].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}

function Skeleton({ widths, spaced = false }: { widths: readonly string[]; spaced?: boolean }) {
  return (
    <div className={spaced ? styles.skGroupSpaced : undefined}>
      {widths.map((width, index) => (
        <span key={`${width}-${index}`} className={styles.sk} style={{ width }} />
      ))}
    </div>
  );
}

function Doc({ paragraphs, faded = false }: { paragraphs: readonly string[]; faded?: boolean }) {
  return (
    <div className={`${styles.doc} ${faded ? styles.docFaded : styles.docFlex}`}>
      {paragraphs.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
    </div>
  );
}

function DualActions({
  primary,
  secondary,
  primaryMuted = false,
}: {
  primary: string;
  secondary: string;
  primaryMuted?: boolean;
}) {
  return (
    <div className={styles.btns}>
      <div className={`${styles.btn} ${styles.s}`}>{secondary}</div>
      <div
        className={`${styles.btn} ${styles.p}`}
        style={primaryMuted ? { opacity: 0.45 } : undefined}
      >
        {primary}
      </div>
    </div>
  );
}

export function CreateNoteBoard() {
  return (
    <main className={styles.page} style={boardTokens('light')}>
      <h1>Create note</h1>
      <p className={styles.lede}>
        What the sheet does today: pick Essay / Summary / Outline, optionally type instructions,
        wait, read a preview, save or discard. Three screens of setup before you see a word of the
        note. These directions move the note itself to the front.
      </p>
      <span className={styles.surface}>Surface · Configure → hand off to Decide</span>

      <section className={styles.dir}>
        <div className={styles.dirHead}>
          <span className={styles.tag}>Baseline</span>
          <h2>Today</h2>
        </div>
        <p className={styles.why}>
          Full-height modal, header + subtitle sentence, two uppercase section labels, Cancel and
          Create side by side. Nothing here answers the one question — "what kind of note?" — faster
          than a segmented control would.
        </p>
        <div className={styles.row}>
          <Phone caption="Setup">
            <ChatBackdrop lines={['Start with songs you already love…']} />
            <div className={styles.scrim} />
            <Sheet full className={styles.todaySheet}>
              <div className={styles.todayHead}>
                <div className={styles.title}>Transform chat</div>
                <div className={styles.todaySub}>
                  Pick a style or describe how you want this written.
                </div>
              </div>
              <div className={styles.sectionLabel}>TYPE</div>
              <div className={styles.typeRow}>
                <div className={styles.typeChipOn}>Essay</div>
                <div className={styles.typeChip}>Summary</div>
                <div className={styles.typeChip}>Outline</div>
              </div>
              <div className={styles.sectionLabel}>INSTRUCTIONS</div>
              <div className={`${styles.field} ${styles.fieldTall}`}>
                <span className={styles.ph}>e.g. Make it shorter and keep my tone</span>
              </div>
              <div className={styles.spacer} />
              <DualActions primary="Create note" secondary="Cancel" />
            </Sheet>
          </Phone>
        </div>
      </section>

      <section className={styles.dir}>
        <div className={styles.dirHead}>
          <span className={styles.tag}>A · Conservative</span>
          <h2>Tighter sheet</h2>
        </div>
        <p className={styles.why}>
          Same three steps, less of everything. A short detent sheet instead of a full modal, one
          segmented control, one-line field, one button. The subtitle sentence, both section labels
          and Cancel go (swipe down is cancel). The result opens taller, with an editable title.
        </p>
        <p className={styles.cost}>
          Cost: none beyond UI. Still waits for you to press Create before anything is written.
        </p>
        <div className={styles.row}>
          <Phone caption="1 · Setup">
            <ChatBackdrop lines={['Start with songs you already love…', 'Get feedback early…']} />
            <div className={styles.scrim} />
            <Sheet className={styles.sheetGap14}>
              <div className={styles.grab} />
              <div className={styles.title}>Create note</div>
              <Segmented active={0} />
              <div className={styles.field}>
                <span className={styles.ph}>Add instructions</span>
              </div>
              <div className={`${styles.btn} ${styles.p}`}>Create note</div>
            </Sheet>
          </Phone>
          <Phone caption="2 · Writing">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet className={styles.sheetGap14}>
              <div className={styles.grab} />
              <div className={styles.title}>Learning guitar</div>
              <Skeleton widths={['100%', '94%', '97%', '62%']} />
              <div className={`${styles.btn} ${styles.s}`}>Stop</div>
            </Sheet>
          </Phone>
          <Phone caption="3 · Preview">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.sheetGap12}>
              <div className={styles.grab} />
              <div className={`${styles.title} ${styles.serifTitle24}`}>Learning guitar</div>
              <Doc paragraphs={DOC_PARAGRAPHS} />
              <DualActions primary="Save note" secondary="Discard" />
            </Sheet>
          </Phone>
        </div>
      </section>

      <section className={styles.dir}>
        <div className={styles.dirHead}>
          <span className={styles.tag}>B · Strong fit</span>
          <h2>Result first</h2>
        </div>
        <p className={styles.why}>
          Skip the setup screen. Tapping Create note opens the sheet already writing a Summary. The
          format control sits above the note and regenerates in place; everything that bends the
          result lives behind one <b>Adjust</b> button, with quick picks instead of typing. Save is
          always the primary action. Two screens become one.
        </p>
        <p className={styles.cost}>
          Cost: a generation starts on tap, so a wrong default costs one throwaway call. Pick the
          default format deliberately (Summary is cheapest).
        </p>
        <div className={styles.row}>
          <Phone caption="1 · Opens writing">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.sheetGap12}>
              <div className={styles.grab} />
              <Segmented active={1} />
              <div className={`${styles.title} ${styles.serifTitle24}`}>Learning guitar</div>
              <div>
                <Skeleton widths={['100%', '92%', '97%', '70%']} />
                <Skeleton widths={['84%', '60%']} spaced />
              </div>
              <div className={styles.spacer} />
              <DualActions primary="Save" secondary="Adjust" primaryMuted />
            </Sheet>
          </Phone>
          <Phone caption="2 · Ready">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.sheetGap12}>
              <div className={styles.grab} />
              <Segmented active={1} />
              <div className={`${styles.title} ${styles.serifTitle24}`}>Learning guitar</div>
              <Doc
                paragraphs={[
                  'Start with songs you already love, a few chords at a time, and practice 15 to 20 minutes daily.',
                  'Add a free app or a teacher; early habits are hard to spot alone.',
                  'Learn scales and strumming inside the songs. Expect sore fingertips for a few weeks.',
                ]}
              />
              <DualActions primary="Save" secondary="Adjust" />
            </Sheet>
          </Phone>
          <Phone caption="3 · Adjust open">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.sheetGap12}>
              <div className={styles.grab} />
              <Segmented active={1} />
              <Doc
                faded
                paragraphs={[
                  'Start with songs you already love, a few chords at a time, and practice 15 to 20 minutes daily.',
                  'Add a free app or a teacher; early habits are hard to spot alone.',
                ]}
              />
              <div className={styles.chips}>
                {['Shorter', 'Keep my tone', 'Action items', 'More detail'].map((chip) => (
                  <span key={chip} className={styles.chip}>
                    {chip}
                  </span>
                ))}
              </div>
              <div className={`${styles.field} ${styles.on}`}>
                <span className={styles.ph}>Anything else</span>
              </div>
              <DualActions primary="Rewrite" secondary="Cancel" />
            </Sheet>
          </Phone>
        </div>
        <p className={styles.legend}>
          Quick-pick row fades at the right edge (soft mask, no flat cut) per the app's
          horizontal-scroll rule. Chips are controls, so they keep their pill shape; none of the
          rows in the sheet carry per-item borders.
        </p>
      </section>

      <section className={styles.dir}>
        <div className={styles.dirHead}>
          <span className={styles.tag}>C · Divergent</span>
          <h2>Draft in place</h2>
        </div>
        <p className={styles.why}>
          The sheet <i>is</i> the note, not a form about the note. It opens full height on an
          editable serif title and the draft; the body is directly editable. Refining happens with
          the same pill composer you already use in chat ("make it shorter"), format lives behind
          its <b>+</b>. No setup screen, no preview screen, no Adjust drawer. Close and Save sit in
          the header.
        </p>
        <p className={styles.cost}>
          Cost: biggest build. Needs editable draft state and a refine call that takes the current
          draft plus an instruction (today's call takes transcript + instruction only).
        </p>
        <div className={styles.row}>
          <Phone caption="1 · Writing">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.draftSheet}>
              <div className={`${styles.grab} ${styles.grabTight}`} />
              <div className={styles.draftActions}>
                <span className={styles.draftAction}>Close</span>
                <span className={`${styles.draftSave} ${styles.draftSaveMuted}`}>Save</span>
              </div>
              <div className={`${styles.title} ${styles.serifTitle28}`}>Learning guitar</div>
              <Skeleton widths={['100%', '95%', '90%', '55%']} />
              <div className={styles.spacer} />
              <div className={styles.draftComposer}>
                <span className={styles.draftPlus}>+</span>
                <span className={styles.draftPlaceholder}>Refine</span>
                <span className={styles.draftKnob} />
              </div>
            </Sheet>
          </Phone>
          <Phone caption="2 · Ready">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.draftSheet}>
              <div className={`${styles.grab} ${styles.grabTight}`} />
              <div className={styles.draftActions}>
                <span className={styles.draftAction}>Close</span>
                <span className={styles.draftSave}>Save</span>
              </div>
              <div className={`${styles.title} ${styles.serifTitle28}`}>Learning guitar</div>
              <Doc paragraphs={DOC_PARAGRAPHS} />
              <div className={styles.draftComposer}>
                <span className={styles.draftPlus}>+</span>
                <span className={styles.draftPlaceholder}>Refine</span>
                <span className={styles.draftKnob} />
              </div>
            </Sheet>
          </Phone>
          <Phone caption="3 · Refining">
            <ChatBackdrop />
            <div className={styles.scrim} />
            <Sheet full className={styles.draftSheetKbd}>
              <div className={`${styles.grab} ${styles.grabTight}`} />
              <div className={styles.draftActions}>
                <span className={styles.draftAction}>Close</span>
                <span className={styles.draftSave}>Save</span>
              </div>
              <div className={`${styles.title} ${styles.serifTitle28}`}>Learning guitar</div>
              <Doc paragraphs={[DOC_PARAGRAPHS[0]!]} />
            </Sheet>
            <div className={styles.kbd} />
            <div className={styles.draftRefine}>
              <div className={styles.chips}>
                {['Essay', 'Summary', 'Outline', 'Shorter'].map((chip) => (
                  <span key={chip} className={styles.chip}>
                    {chip}
                  </span>
                ))}
              </div>
              <div className={`${styles.draftComposer} ${styles.draftComposerActive}`}>
                <span className={styles.draftPlus}>+</span>
                <span className={styles.draftPlaceholderActive}>Make it shorter</span>
                <span className={styles.draftKnobActive} />
              </div>
            </div>
          </Phone>
        </div>
        <p className={styles.legend}>
          The quick-pick row above the field only appears while typing; tapping a format chip
          rewrites in that shape. The draft stays editable by hand the whole time.
        </p>
      </section>

      <section className={styles.dir}>
        <div className={styles.dirHead}>
          <span className={styles.tag}>Recommendation</span>
          <h2>B, with C's editable title</h2>
        </div>
        <p className={styles.why}>
          B kills the setup screen and the wait-then-judge loop with the smallest build: format
          switching and Adjust reuse today's generate call, and the chat-to-note route already holds
          a loading/preview phase. C is the better product but needs a refine-from-draft API first,
          so it's a good second step. A is a safe fallback if you want zero behavior change.
        </p>
      </section>

      <footer className={styles.footer}>
        Palette and radii are lifted from Omiro's light theme (packages/ui tokens: background
        #f6f3ec, primary #2f5d50, secondary #ebe6da, border #e3ddcc). Geist and Fraunces fall back
        to system fonts in this file, so letterforms differ slightly from the app. Note copy is
        drafted from the real guitar chat on the test simulator; the chat-to-note API is unchanged
        by these mocks. Nothing here is built; shipped app files are untouched.
      </footer>
    </main>
  );
}
