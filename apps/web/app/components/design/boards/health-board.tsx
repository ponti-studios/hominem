import type { ReactNode } from 'react';

import healthDashboardBefore from './assets/health-dashboard-before.jpg';
import kitchenBefore from './assets/kitchen-before.jpg';
import { boardTokens } from './board-tokens';

import styles from './health-board.module.css';

function ImagePhone({ alt, caption, src }: { alt: string; caption: string; src: string }) {
  return (
    <figure>
      <div className={`${styles.phone} ${styles.before}`}>
        <img alt={alt} src={src} />
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Phone({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure>
      <div className={styles.phone}>
        <div className={styles.island} />
        <div className={styles.status}>22:32</div>
        <div className={styles.scr}>{children}</div>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function Row({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={[styles.r, className].filter(Boolean).join(' ')}>{children}</div>;
}

function Pain({ level, children }: { level: 'hi' | 'mid' | 'lo'; children: ReactNode }) {
  return <span className={`${styles.pain} ${styles[level]}`}>{children}</span>;
}

function IconRow({
  icon,
  label,
  trailing,
}: {
  icon: string;
  label: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <Row>
      <span className={styles.ic}>{icon}</span>
      <div className={styles.l}>{label}</div>
      {trailing}
    </Row>
  );
}

function Chevron({ arrow = false }: { arrow?: boolean }) {
  return <span className={styles.chev}>{arrow ? '↗' : '›'}</span>;
}

function ToolsGroup({ withKitchenCount = false }: { withKitchenCount?: boolean }) {
  return (
    <>
      <div className={styles.gl}>Tools</div>
      <div className={styles.group}>
        <IconRow
          icon="🍴"
          label="Kitchen"
          trailing={
            <>
              {withKitchenCount ? <span className={styles.v}>14 items</span> : null}
              <Chevron />
            </>
          }
        />
        <IconRow icon="💊" label="Medication" trailing={<Chevron />} />
        <IconRow icon="＋" label="Hospitals" trailing={<Chevron arrow />} />
        <IconRow icon="i" label="Health info" trailing={<Chevron arrow />} />
        <IconRow icon="M" label="Medicare plans" trailing={<Chevron arrow />} />
      </div>
    </>
  );
}

export function HealthBoard() {
  return (
    <main className={styles.page} style={boardTokens('light')}>
      <h1>Health, redesigned</h1>
      <p className={styles.lede}>
        Every screen answers one question, then gets out of the way. Rules applied: cut before
        arranging, no sentences on the main surface, one bordered container per list with hairlines
        between rows, one accent, tone by meaning, secondary controls behind one button.
      </p>
      <span className={styles.chipTag}>
        Plan · Dashboard is Monitor · Lists are Operate · Forms are Configure
      </span>
      <p className={styles.sample}>
        Sample data throughout (names, dates, quantities). Layout, copy length and states are the
        design; real data comes from the app.
      </p>

      <section className={styles.section}>
        <div className={styles.tag}>1 · Dashboard</div>
        <h2>What's next for me?</h2>
        <p className={styles.q}>
          <b>Before:</b> a subtitle sentence, three stat cards (two of them zero), a "What do you
          need today?" card with two big buttons, an empty-state card with another button, then a
          card per tool with a description sentence under each. <b>After:</b> the next visit is the
          hero, symptoms and tools are two grouped lists, and everything you add goes through one{' '}
          <b>+</b>.
        </p>
        <div className={styles.row}>
          <ImagePhone alt="Current health dashboard" caption="Today" src={healthDashboardBefore} />
          <Phone caption="After · with data">
            <div className={styles.nav}>
              <div className={styles.circ}>≡</div>
              <div className={styles.circ}>+</div>
            </div>
            <div className={styles.ttl}>Health</div>
            <div className={styles.hero}>
              <div className={styles.over}>Next visit</div>
              <div className={styles.big}>Tue 17 Dec, 9:30</div>
              <div className={styles.sub}>Dr Okafor · GP</div>
            </div>
            <div className={styles.gl}>Symptoms</div>
            <div className={styles.group}>
              <Row>
                <div className={styles.l}>
                  Headache<small>3 days</small>
                </div>
                <Pain level="mid">6</Pain>
                <Chevron />
              </Row>
              <Row>
                <div className={styles.l}>
                  Lower back<small>1 week</small>
                </div>
                <Pain level="lo">3</Pain>
                <Chevron />
              </Row>
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Resolved</div>
                <span className={styles.v}>1</span>
                <Chevron />
              </Row>
            </div>
            <ToolsGroup withKitchenCount />
          </Phone>
          <Phone caption="After · empty">
            <div className={styles.nav}>
              <div className={styles.circ}>≡</div>
              <div className={styles.circ}>+</div>
            </div>
            <div className={styles.ttl}>Health</div>
            <div className={styles.hero}>
              <div className={styles.over}>Next visit</div>
              <div className={`${styles.big} ${styles.mute}`}>None booked</div>
              <span className={`${styles.chip} ${styles.on} ${styles.emptyChip}`}>Add a visit</span>
            </div>
            <div className={styles.gl}>Symptoms</div>
            <div className={styles.group}>
              <IconRow icon="＋" label="Track a symptom" trailing={<Chevron />} />
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Resolved</div>
                <span className={styles.v}>1</span>
                <Chevron />
              </Row>
            </div>
            <ToolsGroup />
          </Phone>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tag}>2 · Symptoms</div>
        <h2>What's bothering me, and how bad?</h2>
        <p className={styles.q}>
          The list is the screen. Pain is a tinted number (green ≤3, amber 4–6, red ≥7), not a
          sentence. Adding is the first row: type, return. The detail screen is one control (the
          1–10 scale) and tap-to-edit notes, saved as you go, so there's no Save button. Resolve is
          the primary action; Remove moves into the header menu.
        </p>
        <div className={styles.row}>
          <Phone caption="List">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Health</div>
            </div>
            <div className={styles.ttl}>Symptoms</div>
            <div className={styles.group}>
              <div className={styles.fld}>
                <span className={styles.chainIcon}>＋</span>
                <span className={styles.ph}>Add a symptom</span>
              </div>
            </div>
            <div className={styles.gl}>Active</div>
            <div className={styles.group}>
              <Row>
                <div className={styles.l}>
                  Headache<small>3 days · worse in the evening</small>
                </div>
                <Pain level="mid">6</Pain>
              </Row>
              <Row>
                <div className={styles.l}>
                  Lower back<small>1 week</small>
                </div>
                <Pain level="lo">3</Pain>
              </Row>
              <Row>
                <div className={styles.l}>
                  Dizziness<small>Today</small>
                </div>
                <Pain level="hi">8</Pain>
              </Row>
            </div>
            <div className={styles.group}>
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Resolved</div>
                <span className={styles.v}>3</span>
                <Chevron />
              </Row>
            </div>
          </Phone>
          <Phone caption="Detail">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Symptoms</div>
              <div className={styles.iconRow}>
                <span className={styles.saved} />
                <div className={styles.circ} style={{ fontSize: 18 }}>
                  ⋯
                </div>
              </div>
            </div>
            <div className={styles.hero}>
              <div className={styles.over}>3 days</div>
              <div className={styles.big}>Headache</div>
            </div>
            <div className={styles.gl}>Pain</div>
            <div className={styles.scale}>
              {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                <span key={value} className={value === 6 ? styles.on : undefined}>
                  {value}
                </span>
              ))}
            </div>
            <div className={styles.gl}>Notes</div>
            <div className={styles.group}>
              <div className={`${styles.fld} ${styles.tallField}`}>
                Worse in the evening, better after water
                <span className={styles.caret} />
              </div>
            </div>
            <div className={styles.spacer} />
            <div className={`${styles.btn} ${styles.p}`}>Resolve</div>
          </Phone>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tag}>3 · Visits</div>
        <h2>When is my next appointment?</h2>
        <p className={styles.q}>
          Rows lead with the date, because that is what you scan for. Remove is a swipe, not a
          button on every row. Adding a visit starts from quick times; the pickers and location only
          appear when you need them.
        </p>
        <div className={styles.row}>
          <Phone caption="List · swipe to remove">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Health</div>
              <div className={styles.circ}>+</div>
            </div>
            <div className={styles.ttl}>Visits</div>
            <div className={styles.gl}>Upcoming</div>
            <div className={styles.group}>
              <Row className={styles.tallRow}>
                <div className={styles.dt}>
                  <i>Tue</i>
                  <b>17</b>
                </div>
                <div className={styles.l}>
                  Dr Okafor<small>GP · 9:30 · Elm Street Clinic</small>
                </div>
              </Row>
              <div className={styles.sw}>
                <div className={styles.rm}>Remove</div>
                <div className={styles.in}>
                  <Row className={styles.tallRow}>
                    <div className={styles.dt}>
                      <i>Mon</i>
                      <b>13</b>
                    </div>
                    <div className={styles.l}>
                      Dr Lindqvist<small>Dentist · 14:00</small>
                    </div>
                  </Row>
                </div>
              </div>
            </div>
            <div className={styles.gl}>Past</div>
            <div className={`${styles.group} ${styles.soften}`}>
              <Row className={styles.pastRow}>
                <div className={styles.dt}>
                  <i>Nov</i>
                  <b>28</b>
                </div>
                <div className={styles.l}>
                  Dr Okafor<small>GP · Completed</small>
                </div>
              </Row>
            </div>
          </Phone>
          <Phone caption="New visit">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Visits</div>
            </div>
            <div className={styles.ttl}>New visit</div>
            <div className={styles.group}>
              <div className={styles.fld}>
                <span className={styles.lab}>Clinician</span>
                <span>
                  Dr Okafor
                  <span className={styles.caret} />
                </span>
              </div>
              <Row className={styles.noSpaceRow} />
              <Row>
                <span className={`${styles.lab} ${styles.mutedText}`}>Specialty</span>
                <span className={styles.mutedValue}>Optional</span>
              </Row>
            </div>
            <div className={styles.gl}>When</div>
            <div className={styles.chips}>
              <span className={`${styles.chip} ${styles.on}`}>Tomorrow 9:00</span>
              <span className={styles.chip}>Next week</span>
              <span className={styles.chip}>Pick a date</span>
            </div>
            <div className={styles.group}>
              <Row>
                <div className={styles.l}>Wed 18 Dec</div>
                <span className={styles.v}>9:00</span>
              </Row>
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Location</div>
                <span className={`${styles.v} ${styles.mutedValue}`}>Optional</span>
              </Row>
            </div>
            <div className={styles.spacer} />
            <div className={`${styles.btn} ${styles.p}`}>Save visit</div>
          </Phone>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tag}>4 · Kitchen</div>
        <h2>What do I have, and what did that meal use?</h2>
        <p className={styles.q}>
          <b>Before:</b> a subtitle sentence, a segmented control, two competing buttons, a labelled
          search box, then an empty-state sentence. <b>After:</b> stock is one list with amounts on
          the right; <b>+</b> adds an item, one bottom button logs a meal. Tapping a row opens one
          control that shows the result as you change it (the number updates live). Logging a meal
          means tapping stock you already have, not searching and typing into fields.
        </p>
        <div className={styles.row}>
          <ImagePhone alt="Current kitchen screen" caption="Today" src={kitchenBefore} />
          <Phone caption="Stock">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Health</div>
              <div className={styles.circ}>+</div>
            </div>
            <div className={styles.ttl}>Kitchen</div>
            <div className={styles.seg}>
              <span className={styles.on}>Stock</span>
              <span>Meals</span>
            </div>
            <div className={styles.group}>
              <Row>
                <div className={styles.l}>Eggs</div>
                <span className={styles.v}>6 each</span>
              </Row>
              <Row>
                <div className={styles.l}>Olive oil</div>
                <span className={styles.v}>300 ml</span>
              </Row>
              <Row>
                <div className={styles.l}>Rice</div>
                <span className={styles.v}>1200 g</span>
              </Row>
              <Row>
                <div className={styles.l}>Spinach</div>
                <Pain level="hi">Out</Pain>
              </Row>
              <Row>
                <div className={styles.l}>Pasta</div>
                <span className={styles.v}>2 packs</span>
              </Row>
            </div>
            <div className={styles.spacer} />
            <div className={`${styles.btn} ${styles.p}`}>Log a meal</div>
          </Phone>
          <figure>
            <div className={styles.phone}>
              <div className={styles.island} />
              <div className={styles.status}>22:32</div>
              <div className={`${styles.scr} ${styles.overlay}`}>
                <div className={styles.nav}>
                  <div className={styles.back}>‹ Health</div>
                </div>
                <div className={styles.group}>
                  <Row>
                    <div className={styles.l}>Eggs</div>
                    <span className={styles.v}>6 each</span>
                  </Row>
                </div>
              </div>
              <div className={styles.scrim} />
              <div className={styles.sheet}>
                <div className={styles.grab} />
                <div className={styles.sheetTitle}>Eggs</div>
                <div className={styles.seg}>
                  <span className={styles.on}>Add</span>
                  <span>Set count</span>
                </div>
                <div className={styles.sheetRow}>
                  <div className={styles.step}>−</div>
                  <div className={styles.num}>+6</div>
                  <div className={styles.step}>+</div>
                </div>
                <div className={styles.sheetCenter}>
                  6 → <b>12 each</b>
                </div>
                <div className={`${styles.btn} ${styles.p}`}>Save</div>
              </div>
            </div>
            <figcaption>Tap a row</figcaption>
          </figure>
          <Phone caption="Log a meal · tap what you used">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Kitchen</div>
            </div>
            <div className={styles.ttl}>Log a meal</div>
            <div className={styles.group}>
              <div className={styles.fld}>
                <span>
                  Omelette
                  <span className={styles.caret} />
                </span>
              </div>
            </div>
            <div className={styles.gl}>Used</div>
            <div className={styles.group}>
              <Row>
                <div className={styles.l}>Eggs</div>
                <Pain level="lo">2 each</Pain>
              </Row>
              <Row>
                <div className={styles.l}>Olive oil</div>
                <Pain level="lo">15 ml</Pain>
              </Row>
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Rice</div>
                <span className={`${styles.v} ${styles.mutedValue}`}>1200 g</span>
              </Row>
              <Row>
                <div className={`${styles.l} ${styles.mutedText}`}>Pasta</div>
                <span className={`${styles.v} ${styles.mutedValue}`}>2 packs</span>
              </Row>
            </div>
            <div className={styles.spacer} />
            <div className={`${styles.btn} ${styles.p}`}>Log meal</div>
          </Phone>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tag}>5 · Medication</div>
        <h2>How many doses do I have left?</h2>
        <p className={styles.q}>
          The answer is the hero and updates as you type. Quick picks for the usual dose instead of
          a labelled field you type into.
        </p>
        <div className={styles.row}>
          <Phone caption="Calculator">
            <div className={styles.nav}>
              <div className={styles.back}>‹ Health</div>
            </div>
            <div className={styles.ttl}>Medication</div>
            <div className={`${styles.hero} ${styles.heroPad}`}>
              <div className={styles.over}>Doses left</div>
              <div className={`${styles.num} ${styles.numLarge}`}>12</div>
              <div className={styles.sub}>+ 0.5 left over</div>
            </div>
            <div className={styles.gl}>Left</div>
            <div className={styles.group}>
              <div className={styles.fld}>
                <span>
                  30
                  <span className={styles.caret} />
                </span>
              </div>
            </div>
            <div className={styles.gl}>Per dose</div>
            <div className={styles.chips}>
              <span className={styles.chip}>½</span>
              <span className={styles.chip}>1</span>
              <span className={`${styles.chip} ${styles.on}`}>2.5</span>
              <span className={styles.chip}>Custom</span>
            </div>
          </Phone>
        </div>
      </section>

      <section className={styles.section}>
        <div className={styles.tag}>What changes</div>
        <div className={styles.cuts}>
          <div>
            <h3>Cut</h3>
            <ul>
              <li>Subtitle sentences on every screen</li>
              <li>The three stat cards, and the "What do you need today?" card</li>
              <li>A bordered card around every row; each list is one container</li>
              <li>Description sentences under each tool</li>
              <li>
                Duplicate Add buttons, the labelled search box, and Save on symptom detail (it saves
                as you go)
              </li>
              <li>Remove buttons on every visit row (swipe instead)</li>
            </ul>
          </div>
          <div>
            <h3>Behavior that changes</h3>
            <ul>
              <li>Symptom detail autosaves like the note editor does</li>
              <li>Pain is tapped on a 1–10 scale instead of typed</li>
              <li>Kitchen "Activity" is called Meals</li>
              <li>Logging a meal picks from stock instead of search plus typing</li>
              <li>
                One <b>+</b> on the dashboard adds a symptom or a visit
              </li>
            </ul>
          </div>
        </div>
        <div className={styles.ok}>
          <div className={`${styles.tag} ${styles.dangerTag}`}>Needs your OK · navigation</div>
          <p className={`${styles.q} ${styles.qWide}`}>
            Four screens exist only to link out or point at other screens: <b>Health information</b>
            , <b>Tools</b> (an index), <b>Hospitals</b> and <b>Medicare plans</b>. The redesign
            turns them into rows on the dashboard that open Apple Maps, the NHS and medicare.gov
            directly, and drops the screens. That removes four routes. It's the one change that
            touches information architecture, so it's yours to approve.
          </p>
        </div>
      </section>

      <footer className={styles.footer}>
        Colors, radii and spacing come from Omiro's light theme (background #f6f3ec, primary
        #2f5d50, border #e3ddcc). Amber is a stand-in for the theme's warning tone. Geist falls back
        to system fonts here. "Before" frames are real simulator screenshots from the current build.
        Nothing is built; app files are untouched.
      </footer>
    </main>
  );
}
