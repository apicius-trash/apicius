// The drawings of the cooking techniques (docs/adr/0040), all 240 × 160, in fixed colors on their own
// light tile, so they look the same in light and dark mode.
// Sizes and temperatures follow the sources in src/lib/techniques.js. The moving parts have tech-* classes, animated in
// index.css and still for people who ask for less motion. The text beside a drawing says the same, so it is decorative.

const C = {
  tile: '#F6E9D7', inside: '#756357', sauce: '#B8642C', sauceLight: '#DE9A5B',
  board: '#C8965A', grain: '#B5834A', pan: '#4A3D35', rim: '#64544A', handle: '#2F2620', steel: '#C9CED2', edge: '#9AA3AA',
  water: '#8CC7DB', bubble: '#E9F7FB', carrot: '#E8752A', carrotLight: '#F7A062', carrotDark: '#B9531A',
  green: '#5E9E4B', greenLight: '#8CC474', greenDark: '#3F7433', flame: '#E8752A', flameLight: '#F6C15B',
  egg: '#FFF7EA', yolk: '#F2B134', meat: '#C4574E', crust: '#6B3A1F', oil: '#E6C25A', wood: '#B98550', cream: '#FFF9EE', batter: '#E9B870', batterDark: '#D39D52',
}

// The same scattered places on every visit, so a drawing never changes between two renders.
function scatter(count, seed) {
  let s = seed
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647
  return Array.from({ length: count }, () => [next(), next(), next(), next()])
}
const CRUMBS = scatter(190, 7)
const BUBBLES = scatter(26, 11)

function Board({ children }) {
  return (
    <>
      <rect x="8" y="14" width="224" height="132" rx="14" fill={C.board} />
      {[44, 80, 116].map((y) => <line key={y} x1="22" x2="218" y1={y} y2={y} stroke={C.grain} strokeWidth="1.5" />)}
      {children}
    </>
  )
}

function Cube({ x, y, size = 14 }) {
  const d = size * 0.34
  return (
    <>
      <rect x={x} y={y} width={size} height={size} fill={C.carrot} />
      <path d={`M${x} ${y} l${d} ${-d} h${size} l${-d} ${d} z`} fill={C.carrotLight} />
      <path d={`M${x + size} ${y} l${d} ${-d} v${size} l${-d} ${d} z`} fill={C.carrotDark} />
    </>
  )
}

function Flames({ count, height, x = 120, y = 154 }) {
  return Array.from({ length: count }, (_, i) => {
    const cx = x + (i - (count - 1) / 2) * 22
    const flame = (h, w) => `M${cx - w} ${y} q${w * 0.1} ${-h * 0.55} ${w} ${-h} q${w * 0.9} ${h * 0.45} ${w} ${h} z`
    return (
      <g key={i}>
        <path d={flame(height, 7)} fill={C.flame} />
        <path d={flame(height * 0.55, 3.5)} fill={C.flameLight} />
      </g>
    )
  })
}

function Pot({ children, lid = false }) {
  return (
    <>
      <rect x="34" y="52" width="18" height="9" rx="4" fill={C.pan} />
      <rect x="188" y="52" width="18" height="9" rx="4" fill={C.pan} />
      <rect x="48" y="30" width="144" height="100" rx="12" fill={C.pan} />
      <rect x="48" y="30" width="144" height="7" rx="3.5" fill={C.rim} />
      {lid && (
        <>
          <path d="M44 30 q76 -26 152 0 z" fill={C.rim} />
          <rect x="112" y="8" width="16" height="9" rx="4" fill={C.handle} />
        </>
      )}
      {children}
    </>
  )
}

// level 0: poach, 1: simmer, 2: boil.
function PotOfWater({ level }) {
  const surface = [
    'M57 52 h126 v20 h-126 z',
    'M57 53 q16 -5 31.5 0 t31.5 0 t31.5 0 t31.5 0 v20 h-126 z',
    'M57 55 q10.5 -14 21 0 t21 0 t21 0 t21 0 t21 0 t21 0 v20 h-126 z',
  ][level]
  const bubbles = BUBBLES.slice(0, [0, 9, 26][level])
  return (
    <Pot>
      <rect x="57" y="58" width="126" height="63" rx="5" fill={C.water} />
      <path d={surface} fill={C.water} className={level === 2 ? 'tech-wave' : undefined} />
      {level === 0
        ? Array.from({ length: 11 }, (_, i) => (
          <circle key={i} cx={67 + i * 10.6} cy="117" r="2" fill={C.bubble} className="tech-cling" style={{ animationDelay: `${-BUBBLES[i][0] * 2.6}s` }} />
        ))
        : bubbles.map(([a, b, c, d], i) => {
          const time = level === 1 ? 2.4 + c * 1.2 : 0.7 + c * 0.5
          // The still picture has them spread over the water; the animation starts from the bottom.
          return (
            <circle key={i} cx={64 + a * 112} cy={115 - d * 48} r={level === 1 ? 2 + b * 1.6 : 3.5 + b * 4} fill={C.bubble} className="tech-rise"
              style={{ '--tech-from': `${d * 48}px`, '--tech-to': `${d * 48 - 56}px`, animationDuration: `${time}s`, animationDelay: `${-d * time}s` }} />
          )
        })}
      <ellipse cx="120" cy="96" rx="27" ry="14" fill={C.egg} />
      <circle cx="122" cy="93" r="8.5" fill={C.yolk} />
      <Flames count={level + 1} height={[10, 14, 20][level]} />
    </Pot>
  )
}

function Pan({ children }) {
  return (
    <>
      <rect x="176" y="92" width="58" height="10" rx="5" fill={C.handle} />
      <path d="M22 82 h158 l-12 40 q-2 6 -9 6 h-116 q-7 0 -9 -6 z" fill={C.pan} />
      <path d="M32 84 h138 l-9 33 h-120 z" fill={C.inside} />
      <rect x="20" y="79" width="12" height="7" rx="3.5" fill={C.rim} />
      <rect x="170" y="79" width="12" height="7" rx="3.5" fill={C.rim} />
      {children}
    </>
  )
}

// A pan seen from above, for what happens on its bottom.
function PanFromAbove({ children }) {
  return (
    <>
      <rect x="164" y="74" width="72" height="13" rx="6.5" fill={C.handle} />
      <circle cx="98" cy="80" r="74" fill={C.pan} />
      <circle cx="98" cy="80" r="64" fill={C.rim} />
      {children}
    </>
  )
}

function Chop() {
  const pieces = [[46, 50, 34, 28, 5], [98, 42, 28, 32, -4], [148, 52, 36, 24, 4], [194, 44, 26, 26, -5], [44, 110, 28, 30, -4], [92, 104, 38, 26, 5], [144, 112, 26, 30, -5], [192, 106, 34, 28, 4]]
  return (
    <Board>
      {pieces.map(([x, y, w, h, k], i) => (
        <path key={i} d={`M${x - w / 2} ${y - h / 2 + k} L${x + w / 2 - 5} ${y - h / 2} L${x + w / 2} ${y + h / 2 - k / 2} L${x - w / 2 + 6} ${y + h / 2} Z`}
          fill={C.carrot} stroke={C.carrotDark} strokeWidth="2" strokeLinejoin="round" />
      ))}
    </Board>
  )
}

function Dice() {
  return (
    <Board>
      {[0, 1, 2].map((row) => [0, 1, 2, 3, 4, 5, 6].map((col) => <Cube key={`${row}-${col}`} x={27 + col * 27} y={38 + row * 36} size={15} />))}
    </Board>
  )
}

function Mince() {
  return (
    <Board>
      {CRUMBS.map(([a, b, c], i) => {
        const angle = a * 6.283
        const far = Math.sqrt(b)
        const size = 2.6 + c * 2
        return <rect key={i} x={120 + Math.cos(angle) * far * 78} y={80 + Math.sin(angle) * far * 44} width={size} height={size} fill={[C.carrot, C.carrotLight, C.carrotDark][i % 3]} />
      })}
    </Board>
  )
}

function Slice() {
  return (
    <Board>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <ellipse cx={40 + i * 17} cy="92" rx="9" ry="21" fill={C.greenDark} />
          <ellipse cx={37.5 + i * 17} cy="92" rx="8" ry="19" fill="#D7EBC0" />
          <ellipse cx={37.5 + i * 17} cy="92" rx="4" ry="11" fill="#BFDDA0" />
        </g>
      ))}
      <path d="M136 71 h58 q22 2 22 21 t-22 21 h-58 z" fill={C.green} />
      <path d="M140 80 h52" stroke={C.greenLight} strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="136" cy="92" rx="9" ry="21" fill="#D7EBC0" stroke={C.greenDark} strokeWidth="2" />
      <ellipse cx="136" cy="92" rx="4.5" ry="11" fill="#BFDDA0" />
      <g className="tech-cut">
        <rect x="119" y="26" width="5" height="62" rx="1" fill={C.steel} stroke={C.edge} strokeWidth="1" />
        <rect x="117" y="6" width="9" height="24" rx="4" fill={C.handle} />
      </g>
    </Board>
  )
}

function Steam() {
  const floret = (x, y) => (
    <g key={x}>
      <rect x={x - 4} y={y} width="8" height="15" rx="3" fill={C.greenLight} />
      <circle cx={x - 9} cy={y - 2} r="9" fill={C.green} />
      <circle cx={x + 9} cy={y - 2} r="9" fill={C.green} />
      <circle cx={x} cy={y - 9} r="10" fill={C.greenDark} />
    </g>
  )
  return (
    <Pot lid>
      <rect x="57" y="40" width="126" height="81" rx="5" fill={C.inside} />
      <rect x="57" y="106" width="126" height="15" rx="4" fill={C.water} />
      {[72, 100, 128, 156].map((x, i) => (
        <path key={x} d={`M${x + 6} 102 q-7 -8 0 -16 t0 -16 t0 -16`} fill="none" stroke={C.bubble} strokeWidth="3" strokeLinecap="round" className="tech-steam" style={{ animationDelay: `${-i * 0.7}s` }} />
      ))}
      {[84, 120, 156].map((x) => floret(x, 70))}
      <path d="M62 86 h116" stroke={C.steel} strokeWidth="4" strokeLinecap="round" strokeDasharray="9 7" />
      <Flames count={2} height={14} />
    </Pot>
  )
}

function Saute() {
  const pieces = [[52, 0], [74, 1], [96, 0], [118, 1], [140, 0]]
  return (
    <>
      <Pan>
        <path d="M39 110 h124 l-2 7 h-120 z" fill={C.oil} />
        <Flames count={3} height={16} x={101} />
      </Pan>
      {pieces.map(([x, high], i) => (
        <g key={x} className="tech-toss" style={{ animationDelay: `${i * 0.12}s` }}>
          <g transform={`translate(0 ${high ? -34 : -20}) rotate(${i * 23 - 40} ${x} 66)`}>
            <Cube x={x - 7} y={66} size={14} />
          </g>
        </g>
      ))}
      {[[60, 24], [106, 14], [152, 26]].map(([x, y]) => (
        <path key={x} d={`M${x - 13} ${y + 8} q13 -16 26 0`} fill="none" stroke={C.edge} strokeWidth="2.5" strokeLinecap="round" />
      ))}
    </>
  )
}

function Sear() {
  return (
    <>
      <Pan>
        <Flames count={5} height={22} x={101} />
      </Pan>
      <path d="M50 98 q4 -22 34 -22 h34 q32 0 32 22 v10 h-100 z" fill={C.meat} />
      <path d="M62 91 q14 -9 32 -7 M108 84 q18 0 26 8" fill="none" stroke="#E8A59C" strokeWidth="4" strokeLinecap="round" />
      <path d="M50 102 h100 v9 q0 5 -5 5 h-90 q-5 0 -5 -5 z" fill={C.crust} />
      {[64, 100, 136].map((x, i) => (
        <path key={x} d={`M${x} 66 q-6 -8 0 -16 t0 -16`} fill="none" stroke={C.edge} strokeWidth="3" strokeLinecap="round" className="tech-steam" style={{ animationDelay: `${-i * 0.7}s` }} />
      ))}
    </>
  )
}

function Deglaze() {
  return (
    <PanFromAbove>
      {BUBBLES.slice(0, 24).map(([a, b, c], i) => (
        <ellipse key={i} cx={44 + a * 46} cy={40 + b * 80} rx={2.5 + c * 3.5} ry={2 + c * 2} fill={C.crust} />
      ))}
      <path d="M104 17 A64 64 0 0 1 104 143 q-22 -16 -12 -34 t-2 -34 t4 -30 t10 -28 z" fill={C.sauce} />
      <path d="M128 42 q20 18 18 44 M118 118 q12 -6 18 -16" fill="none" stroke={C.sauceLight} strokeWidth="5" strokeLinecap="round" />
      <g className="tech-scrape">
        <path d="M84 76 h26 l-4 24 q-9 7 -18 0 z" fill={C.wood} />
        <path d="M97 78 L126 6" stroke={C.wood} strokeWidth="9" strokeLinecap="round" />
      </g>
    </PanFromAbove>
  )
}

function Fold() {
  return (
    <>
      <path d="M36 62 h168 q-4 84 -60 84 h-48 q-56 0 -60 -84 z" fill={C.edge} />
      <path d="M46 70 h148 q-6 68 -54 68 h-40 q-48 0 -54 -68 z" fill={C.batter} />
      <path d="M62 104 q30 14 58 0 t52 2" fill="none" stroke={C.batterDark} strokeWidth="4" strokeLinecap="round" />
      <path d="M58 74 q-8 -18 12 -22 q6 -22 28 -14 q14 -16 32 0 q22 -8 28 12 q20 4 16 24 q-26 14 -58 10 t-58 -10 z" fill={C.cream} stroke="#E5D6BC" strokeWidth="2" />
      <path d="M120 30 V122 Q120 128 126 128 H150 Q172 126 176 96 Q178 62 150 46" fill="none" stroke={C.handle} strokeWidth="4" strokeLinecap="round" strokeDasharray="10 8" className="tech-path" />
      <path d="M161 40 L147 44 L156 56" fill="none" stroke={C.handle} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="116" y="0" width="8" height="26" rx="4" fill={C.wood} />
      <path d="M110 22 h20 v18 q0 8 -10 8 t-10 -8 z" fill={C.carrot} />
    </>
  )
}

const DRAWINGS = {
  chop: Chop,
  dice: Dice,
  mince: Mince,
  slice: Slice,
  boil: () => <PotOfWater level={2} />,
  simmer: () => <PotOfWater level={1} />,
  poach: () => <PotOfWater level={0} />,
  steam: Steam,
  saute: Saute,
  sear: Sear,
  deglaze: Deglaze,
  fold: Fold,
}

export default function TechniqueDrawing({ id, className = '' }) {
  const Drawing = DRAWINGS[id]
  if (!Drawing) return null
  return (
    <svg viewBox="0 0 240 160" className={className} aria-hidden="true" focusable="false">
      <rect width="240" height="160" rx="14" fill={C.tile} />
      <g transform="translate(12 8) scale(0.9)">
        <Drawing />
      </g>
    </svg>
  )
}
