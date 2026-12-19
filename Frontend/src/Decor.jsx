/* Retro decoration: all inline SVG, no image files needed. */

export function Star({ className = "", style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#fff" d="M12 1.5l3 7.2 7.5.6-5.7 5 1.8 7.4L12 17.6 5.4 21.7l1.8-7.4-5.7-5 7.5-.6z" />
    </svg>
  );
}

export function Ring({ className = "", style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="17" fill="none" stroke="#fff" strokeWidth="3" />
    </svg>
  );
}

/* tetris-style S / Z pieces built from pixel blocks */
export function Piece({ className = "", style, color = "#ffd23f", flip = false }) {
  const shade = "rgba(0,0,0,.18)";
  const blocks = flip
    ? [[0, 0], [1, 0], [1, 1], [2, 1]]
    : [[1, 0], [2, 0], [0, 1], [1, 1]];
  return (
    <svg className={className} style={style} viewBox="0 0 72 48" aria-hidden="true">
      {blocks.map(([x, y]) => (
        <g key={`${x}${y}`}>
          <rect x={x * 24} y={y * 24} width="24" height="24" fill={color} />
          <rect x={x * 24} y={y * 24 + 18} width="24" height="6" fill={shade} />
        </g>
      ))}
    </svg>
  );
}

export function Joystick({ className = "", style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 120 150" aria-hidden="true">
      <defs>
        <radialGradient id="jb" cx="35%" cy="30%" r="70%">
          <stop offset="0" stopColor="#c58bff" /><stop offset="1" stopColor="#5a1ec7" />
        </radialGradient>
        <linearGradient id="jbase" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7d3bf0" /><stop offset="1" stopColor="#3a1296" />
        </linearGradient>
      </defs>
      <ellipse cx="68" cy="124" rx="44" ry="18" fill="#2a0b6b" />
      <path d="M26 100 q0 -10 14 -14 l42 -2 q22 2 24 16 v14 q-2 16 -42 18 q-38 -2 -38 -16z" fill="url(#jbase)" />
      <ellipse cx="62" cy="98" rx="30" ry="10" fill="#2a0b6b" opacity=".55" />
      <path d="M58 98 L74 30" stroke="#4b19b8" strokeWidth="10" strokeLinecap="round" />
      <circle cx="78" cy="26" r="22" fill="url(#jb)" />
      <ellipse cx="70" cy="17" rx="7" ry="4" fill="#fff" opacity=".35" transform="rotate(-25 70 17)" />
    </svg>
  );
}

export function Handheld({ className = "", style }) {
  return (
    <svg className={className} style={style} viewBox="0 0 260 120" aria-hidden="true">
      <defs>
        <linearGradient id="hh" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9a7cff" /><stop offset="1" stopColor="#4a2bb5" />
        </linearGradient>
        <linearGradient id="scr" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6a2bd8" /><stop offset="1" stopColor="#35118f" />
        </linearGradient>
      </defs>
      <rect x="4" y="8" width="252" height="104" rx="52" fill="#2a0b6b" opacity=".6" transform="translate(0 6)" />
      <rect x="4" y="4" width="252" height="104" rx="52" fill="url(#hh)" />
      <rect x="10" y="10" width="240" height="92" rx="46" fill="#3a1aa0" opacity=".55" />
      <rect x="78" y="22" width="104" height="64" rx="10" fill="#1a0a52" />
      <rect x="84" y="28" width="92" height="52" rx="6" fill="url(#scr)" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M${106 + i * 13} 28 l-22 52 h8 l22 -52z`} fill="#b78bff" opacity=".55" />
      ))}
      <path d="M44 38h10v10h10v10H54v10H44V58H34V48h10z" fill="#3fe0ff" />
      <circle cx="206" cy="46" r="6" fill="#3fe0ff" />
      <circle cx="222" cy="58" r="6" fill="#3fe0ff" />
      <circle cx="190" cy="58" r="6" fill="#3fe0ff" opacity=".7" />
      <circle cx="206" cy="70" r="6" fill="#3fe0ff" opacity=".7" />
    </svg>
  );
}

export function Waves() {
  return (
    <svg className="waves" viewBox="0 0 1440 520" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="w1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9a14e0" /><stop offset=".5" stopColor="#6d12c4" /><stop offset="1" stopColor="#2a0b78" />
        </linearGradient>
        <linearGradient id="w2" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a01ae8" /><stop offset="1" stopColor="#4a12ac" />
        </linearGradient>
      </defs>
      <path d="M0 110 C130 60 250 110 350 230 C440 340 570 430 720 440 C870 430 1000 340 1090 230 C1190 110 1310 60 1440 110 V520 H0z" fill="url(#w1)" />
      <path d="M0 300 C150 250 260 300 350 390 C450 480 580 505 720 508 C860 505 990 480 1090 390 C1180 300 1290 250 1440 300 V520 H0z" fill="url(#w2)" opacity=".55" />
      <path d="M0 150 C140 110 250 170 340 270 C430 370 560 450 720 458" fill="none" stroke="#c99bff" strokeOpacity=".35" strokeWidth="1.5" />
      <path d="M1440 150 C1300 110 1190 170 1100 270 C1010 370 880 450 720 458" fill="none" stroke="#c99bff" strokeOpacity=".35" strokeWidth="1.5" />
      {[...Array(9)].map((_, i) => (
        <circle key={i} cx={60 + i * 46} cy={430 + (i % 3) * 18} r={i % 2 ? 3 : 4.5} fill="#c06bff" opacity=".7" />
      ))}
      {[...Array(6)].map((_, i) => (
        <circle key={`r${i}`} cx={1130 + i * 52} cy={470 - (i % 3) * 14} r={i % 2 ? 3 : 4.5} fill="#c06bff" opacity=".6" />
      ))}
    </svg>
  );
}
