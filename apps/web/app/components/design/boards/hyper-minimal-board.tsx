import { colorThemes } from '@ponti-studios/ui/tokens';
import { useState, type ReactNode } from 'react';

import { boardTokens, type BoardMode } from './board-tokens';

import styles from './hyper-minimal-board.module.css';

type Direction = 'a' | 'b' | 'c';
type Screen = 'chats' | 'tasks' | 'detail';
type IconName =
  | 'chat'
  | 'note'
  | 'task'
  | 'person'
  | 'search'
  | 'mic'
  | 'send'
  | 'back'
  | 'dots'
  | 'plus'
  | 'check';

const ICONS: Record<IconName, ReactNode> = {
  chat: (
    <path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-1.8 1.8V11.5A7.5 7.5 0 0 1 10.7 4h1.8A7.5 7.5 0 0 1 20 11.5Z" />
  ),
  note: (
    <>
      <path d="M6 3h8l4 4v14H6Z" />
      <path d="M14 3v4h4" />
      <path d="M9 12h6M9 16h6" />
    </>
  ),
  task: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.6 12.4 2.4 2.4 4.4-5" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-3.8-3.8" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
    </>
  ),
  send: <path d="M12 19V5m-6 6 6-6 6 6" />,
  back: <path d="m14.5 5-6 7 6 7" />,
  dots: (
    <>
      <circle cx="5" cy="12" r=".6" fill="currentColor" />
      <circle cx="12" cy="12" r=".6" fill="currentColor" />
      <circle cx="19" cy="12" r=".6" fill="currentColor" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
};

const CHATS = [
  {
    title: 'Lisbon trip — flights',
    preview: 'Found a direct Thursday morning. Want me to hold it?',
    time: 'Tue',
  },
  {
    title: 'Budget review',
    preview: 'Moved the Amex payment to Friday, fees stay zero.',
    time: '9:41',
  },
  {
    title: 'Pitch draft',
    preview: 'Tightened the opening — same claim, half the words.',
    time: 'Mon',
  },
  {
    title: 'Dad’s birthday',
    preview: 'Booked the small place near the station, 8pm.',
    time: '12 Dec',
  },
  {
    title: 'Tax receipts',
    preview: 'All twelve are in the folder now.',
    time: '8 Dec',
  },
];

const TASK_SECTIONS = [
  {
    name: 'Carried over',
    items: [{ title: 'Renew passport' }],
  },
  {
    name: 'Today',
    items: [
      { title: 'Call the dentist', when: '09:00' },
      { title: 'Send pitch deck to Ana' },
      { title: 'Book trains to Porto' },
      { title: 'Water the plants', done: true },
    ],
  },
  {
    name: 'Upcoming',
    items: [
      { title: 'Pay Amex statement', when: 'Fri' },
      { title: 'Renew the domain', when: '18 Dec' },
    ],
  },
];

const TURNS = [
  ['You', 'Find flights to Lisbon next month, mornings if you can.'],
  [
    'Omiro',
    'Direct options: Thu 12 Mar, 7:40 — lands before lunch. Or Fri 13 Mar, 8:05. The Thursday is quieter and cheaper.',
  ],
  ['You', 'Thursday. And save a note about the hotel.'],
  ['Omiro', 'Held the Thursday flight. Saved “Hotel near Alfama” to Notes.'],
] as const;

const TOKEN_SWATCHES = [
  { label: 'Ground', name: 'cream', color: colorThemes.light.background },
  { label: 'Primary', name: 'forest', color: colorThemes.light.primary },
  { label: 'Ink', color: colorThemes.light['text-primary'] },
  { label: 'Sand', color: colorThemes.light.secondary },
  { label: 'Border', color: colorThemes.light['border-default'] },
  { label: 'Dark primary', name: 'mint', color: colorThemes.dark.primary },
  { label: 'Dark ground', color: colorThemes.dark.background },
];

const SCREEN_CAPTIONS: Record<Screen, string> = {
  chats: 'Chat list',
  tasks: 'Tasks',
  detail: 'Chat',
};

const DIRECTION_CLASS: Record<Direction, string> = {
  a: styles.dirA,
  b: styles.dirB,
  c: styles.dirC,
};

function Icon({ name, size = 21 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

function StatusBar() {
  return (
    <div className={styles.statusbar}>
      <span>9:41</span>
      <div className={styles.sicons}>
        <i style={{ width: 3, height: 5 }} />
        <i style={{ width: 3, height: 8 }} />
        <i style={{ width: 3, height: 11 }} />
        <i style={{ width: 22, height: 10, borderRadius: 3, opacity: 0.9 }} />
      </div>
    </div>
  );
}

function Dock({ active }: { active: 'chat' | 'tasks' }) {
  const items: Array<{ key: string; icon: IconName; size?: number }> = [
    { key: 'chat', icon: 'chat' },
    { key: 'notes', icon: 'note' },
    { key: 'tasks', icon: 'task' },
    { key: 'person', icon: 'person', size: 20 },
  ];

  return (
    <div className={styles.dockwrap}>
      <div className={styles.dock}>
        {items.map((item) => (
          <div key={item.key} className={`${styles.item} ${item.key === active ? styles.on : ''}`}>
            <Icon name={item.icon} size={item.size} />
          </div>
        ))}
      </div>
      <div className={styles.homebar} />
    </div>
  );
}

function Composer() {
  return (
    <div className={styles.composer}>
      <span className={styles.ph}>Message…</span>
      <span className={styles.mic} role="img" aria-label="Tap to talk">
        <Icon name="mic" size={20} />
      </span>
      <span className={styles.send} role="img" aria-label="Send">
        <Icon name="send" size={19} />
      </span>
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <div className={styles.eyebrow}>
      <span className={styles.dot} />
      {children}
    </div>
  );
}

function IconButton({ icon, size, ink = false }: { icon: IconName; size?: number; ink?: boolean }) {
  return (
    <span className={`${styles.iconbtn} ${ink ? styles.ink : ''}`}>
      <Icon name={icon} size={size} />
    </span>
  );
}

function ChatRows({ direction }: { direction: Direction }) {
  return (
    <>
      {CHATS.map((chat, index) =>
        direction === 'b' ? (
          <div key={chat.title} className={styles.lrow}>
            <span className={styles.lNum}>{String(index + 1).padStart(2, '0')}</span>
            <div className={styles.lMain}>
              <div className={styles.lTitle}>{chat.title}</div>
              <div className={styles.lPrev}>{chat.preview}</div>
            </div>
            <span className={styles.lTime}>{chat.time}</span>
          </div>
        ) : (
          <div key={chat.title} className={styles.lrow}>
            <div className={styles.lMain}>
              <div className={styles.lTitle}>{chat.title}</div>
              <div className={styles.lPrev}>{chat.preview}</div>
            </div>
            <span className={styles.lTime}>{chat.time}</span>
          </div>
        ),
      )}
    </>
  );
}

function ChatsScreen({ direction }: { direction: Direction }) {
  if (direction === 'a') {
    return (
      <>
        <Eyebrow>Wed · 9 Dec</Eyebrow>
        <div className={styles.pTitle}>Chats</div>
        <div className={styles.searchline}>
          <Icon name="search" size={18} /> Search
        </div>
        <div>
          <ChatRows direction={direction} />
        </div>
        <div className={styles.fab} role="img" aria-label="New chat">
          <Icon name="plus" size={20} />
        </div>
        <Dock active="chat" />
      </>
    );
  }

  if (direction === 'b') {
    return (
      <>
        <div className={styles.bhead}>
          <span className={styles.bn}>INDEX — 01</span>
          <span className={styles.bt}>Chats</span>
          <span className={styles.bn}>05 OPEN</span>
          <span className={styles.sp} />
          <IconButton icon="search" size={18} ink />
        </div>
        <div className={styles.bSearch}>
          <Icon name="search" size={18} /> Search
        </div>
        <div>
          <ChatRows direction={direction} />
        </div>
        <Dock active="chat" />
      </>
    );
  }

  return (
    <>
      <div className={styles.toprow}>
        <Eyebrow>Chats</Eyebrow>
        <IconButton icon="search" size={18} ink />
        <IconButton icon="person" size={20} />
      </div>
      <div>
        <ChatRows direction={direction} />
      </div>
      <Dock active="chat" />
    </>
  );
}

function TasksScreen({ direction }: { direction: Direction }) {
  const openToday =
    TASK_SECTIONS.find((section) => section.name === 'Today')?.items.filter((item) => !item.done)
      .length ?? 0;

  let header: ReactNode = null;
  if (direction === 'c') {
    header = (
      <>
        <div className={styles.toprow}>
          <Eyebrow>Tasks</Eyebrow>
          <IconButton icon="search" size={18} ink />
          <IconButton icon="person" size={20} />
        </div>
        <div className={styles.hero}>
          <div className={styles.big}>{openToday}</div>
          <div className={styles.lab}>to do today</div>
        </div>
      </>
    );
  } else if (direction === 'a') {
    header = (
      <>
        <Eyebrow>Wed · 9 Dec</Eyebrow>
        <div className={styles.pTitle}>Tasks</div>
        <div className={styles.searchline}>
          <Icon name="search" size={18} /> Search
        </div>
      </>
    );
  } else {
    header = (
      <div className={styles.bhead}>
        <span className={styles.bn}>INDEX — 03</span>
        <span className={styles.bt}>Tasks</span>
        <span className={styles.bn}>{`${openToday} TODAY`}</span>
        <span className={styles.sp} />
        <IconButton icon="search" size={18} ink />
      </div>
    );
  }

  return (
    <>
      {header}
      {TASK_SECTIONS.map((section) => {
        if (direction === 'c' && section.name === 'Carried over') {
          return (
            <div key={section.name} className={styles.carry} style={{ marginTop: 20 }}>
              <b>1</b> carried over — Renew passport <span style={{ marginLeft: 'auto' }}>›</span>
            </div>
          );
        }

        const openCount = section.items.filter((item) => !item.done).length;
        const sectionLabel =
          direction === 'c' && section.name === 'Today' ? (
            <div className={styles.sect}>
              Today<span className={styles.n}>{openToday}</span>
            </div>
          ) : (
            <div className={styles.sect}>
              {section.name}
              {direction === 'b' ? <span style={{ flex: 1 }} /> : null}
              <span className={styles.n}>{openCount}</span>
            </div>
          );

        return (
          <div key={section.name}>
            {sectionLabel}
            {section.items.map((item, index) => (
              <div key={item.title} className={`${styles.trow} ${item.done ? styles.done : ''}`}>
                {direction === 'b' ? (
                  <span className={styles.tNum}>{String(index + 1).padStart(2, '0')}</span>
                ) : null}
                <span className={styles.box}>
                  {item.done ? <Icon name="check" size={14} /> : null}
                </span>
                <span className={styles.tt}>{item.title}</span>
                {item.when ? <span className={styles.when}>{item.when}</span> : null}
              </div>
            ))}
          </div>
        );
      })}
      {direction === 'a' ? (
        <div className={styles.fab} role="img" aria-label="New task">
          <Icon name="plus" size={20} />
        </div>
      ) : null}
      <Dock active="tasks" />
    </>
  );
}

function DetailScreen({ direction }: { direction: Direction }) {
  const turns = TURNS.map(([who, text]) => (
    <div key={text} className={`${styles.turn} ${who === 'You' ? styles.you : ''}`}>
      <div className={styles.who}>{who}</div>
      <div className={styles.tx}>{text}</div>
    </div>
  ));

  const head =
    direction === 'b' ? (
      <div className={styles.dhead}>
        <IconButton icon="back" size={20} ink />
        <div className={styles.dt}>
          <div className={styles.t}>Lisbon trip — flights</div>
          <div className={styles.s}>CHAT · 4 TURNS</div>
        </div>
        <IconButton icon="dots" size={20} ink />
      </div>
    ) : (
      <div className={styles.dhead}>
        <IconButton icon="back" size={20} ink />
        <div className={styles.dt}>
          <div className={styles.t}>Lisbon trip — flights</div>
          <div className={styles.s}>4 turns</div>
        </div>
        <IconButton icon="dots" size={20} ink />
      </div>
    );

  return (
    <>
      <div className={direction === 'b' ? styles.pad : undefined}>{head}</div>
      {direction === 'b' ? <div className={styles.pad}>{turns}</div> : turns}
      <Composer />
      <Dock active="chat" />
    </>
  );
}

function Phone({
  caption,
  direction,
  screen,
}: {
  caption: string;
  direction: Direction;
  screen: Screen;
}) {
  return (
    <figure>
      <div className={styles.phone}>
        <StatusBar />
        <div className={styles.scr}>
          {screen === 'chats' ? <ChatsScreen direction={direction} /> : null}
          {screen === 'tasks' ? <TasksScreen direction={direction} /> : null}
          {screen === 'detail' ? <DetailScreen direction={direction} /> : null}
        </div>
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

const DIRECTIONS: Array<{
  id: Direction;
  label: string;
  name: string;
  note: ReactNode;
  trade: ReactNode;
}> = [
  {
    id: 'a',
    label: 'Direction A',
    name: 'Paper',
    note: (
      <>
        Closest to home, just stripped. Content sits straight on the cream ground — no cards, no
        search box (it’s a plain line until you tap it), rows separated by hairlines only. Big Geist
        title stays, floating dock and composer stay as the only filled objects. Notes uses this
        exact list pattern.
      </>
    ),
    trade: (
      <>
        <b>Trade-off:</b> safest, still clearly Omiro. Least “new”. Row tap targets shrink a touch —
        keep row height ≥52pt when built.
      </>
    ),
  },
  {
    id: 'b',
    label: 'Direction B',
    name: 'Ledger',
    note: (
      <>
        The index-card version. Mono numbers and timestamps, section headers as tinted ledger
        strips, everything flush edge-to-edge, dock becomes a flat bar instead of a floating pill.
        Green only marks the active thing. Most distinctive, densest, feels like a well-kept
        notebook index.
      </>
    ),
    trade: (
      <>
        <b>Trade-off:</b> strongest identity, most to re-learn. Mono previews are less scannable at
        a glance — titles carry the list.
      </>
    ),
  },
  {
    id: 'c',
    label: 'Direction C',
    name: 'One Thing',
    note: (
      <>
        Most radical, most minimal. No big titles on list screens — a small mono eyebrow and two
        quiet round buttons (search, account). Tasks opens with the one number that matters: today’s
        count. Chat is plain talk on paper, your words in forest green, composer is just a line and
        a mic. One tap starts voice — nothing auto-listens.
      </>
    ),
    trade: (
      <>
        <b>Trade-off:</b> calmest and fastest once learned. Search hidden behind an icon and no page
        titles costs discoverability for new people.
      </>
    ),
  },
];

export function HyperMinimalBoard() {
  const [mode, setMode] = useState<BoardMode>('light');

  return (
    <main className={styles.page} style={boardTokens(mode)} data-theme={mode}>
      <div className={styles.inner}>
        <div className={styles.tweaks}>
          <div className={styles.grp} role="group" aria-label="Theme">
            <button type="button" aria-pressed={mode === 'light'} onClick={() => setMode('light')}>
              Light
            </button>
            <button type="button" aria-pressed={mode === 'dark'} onClick={() => setMode('dark')}>
              Dark
            </button>
          </div>
        </div>

        <h1>Omiro, hyper minimal</h1>
        <p className={styles.lede}>
          Same brand colors, way less furniture. This is an <strong>Operate</strong> surface — you
          scan and act — so no hero, no card galleries. Each screen answers one question:{' '}
          <em>what needs me?</em> Cards, boxes and fills go; hairlines, type size and space do the
          hierarchy. Three directions below, same content in each. Nothing here is built — pick one
          and I’ll tighten it.
        </p>

        <div className={styles.tokens} aria-label="Core brand tokens">
          {TOKEN_SWATCHES.map((token) => (
            <span key={token.label} className={styles.tok}>
              <i style={{ background: token.color }} />
              <b>{token.label}</b> {token.name ? `${token.name} ` : ''}
              {token.color}
            </span>
          ))}
        </div>
        <p className={styles.rules}>
          <span>
            <b>Held in all three:</b> tokens unchanged from{' '}
            <span className={styles.mono}>@ponti-studios/ui</span>
          </span>
          <span>dock stays 64pt, no red at rest</span>
          <span>mic is tap-to-talk — you start every turn</span>
          <span>round icon buttons = tint + 1pt border, same size in a row</span>
          <span>press = spring scale .96, Reduce Motion = fade</span>
        </p>

        {DIRECTIONS.map((direction) => (
          <section
            key={direction.id}
            className={`${styles.dir} ${DIRECTION_CLASS[direction.id]}`}
            data-dir={direction.id}
          >
            <div className={styles.dirLabel}>{direction.label}</div>
            <h2 className={styles.dirName}>{direction.name}</h2>
            <p className={styles.dirNote}>{direction.note}</p>
            <p className={styles.dirTrade}>{direction.trade}</p>
            <div className={styles.phones}>
              {(['chats', 'tasks', 'detail'] as const).map((screen) => (
                <Phone
                  key={screen}
                  caption={SCREEN_CAPTIONS[screen]}
                  direction={direction.id}
                  screen={screen}
                />
              ))}
            </div>
          </section>
        ))}

        <footer className={styles.footer}>
          <b>Notes.</b> Tokens are the live ones from{' '}
          <span className={styles.mono}>colorThemes</span> in{' '}
          <span className={styles.mono}>@ponti-studios/ui/tokens</span> (the same values{' '}
          <span className={styles.mono}>apps/omiro/components/theme/tokens.ts</span> maps) — hyper
          minimal here means removing surfaces, not recoloring. Radii survive only on the
          dock/composer; list rows go flat. Content in the frames is illustrative mock data, marked
          as such — nothing shown is built functionality. Motion, when built:{' '}
          <span className={styles.mono}>snappy</span> spring press (scale .96),{' '}
          <span className={styles.mono}>smooth</span> for dock/composer, Reduce Motion swaps
          transforms for a short fade. Tell me A, B, C — or what you’d mix — and I’ll build that one
          properly.
        </footer>
      </div>
    </main>
  );
}
