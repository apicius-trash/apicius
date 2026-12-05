// The Apicius mark (logo 4F "Plate Pin + Check"): a map pin landing on a plate, fork and knife
// beside it, a check mark in the pin's saffron head. Espresso parts use currentColor, so the
// mark follows the text colour (espresso in light mode, cream in dark); saffron is --primary and
// the check is --primary-foreground (always dark on saffron). Files: public/brand/.
export default function ApiciusMark({ className = '', title }) {
  return (
    <svg
      viewBox="-8 12 136 104"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M24 100 A36 10 0 0 0 96 100 L91 105.5 A31 8.5 0 0 1 29 105.5 Z" fill="currentColor" />
      <ellipse cx="60" cy="100" rx="36" ry="10" fill="none" stroke="currentColor" strokeWidth="3" />
      <ellipse cx="60" cy="100" rx="25" ry="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.45" />
      <g fill="currentColor" transform="matrix(1 0 -0.25 0.38 9 100)">
        <rect x="-7" y="-35" width="2.6" height="17" rx="1.3" />
        <rect x="-3.2" y="-35" width="2.6" height="17" rx="1.3" />
        <rect x="0.6" y="-35" width="2.6" height="17" rx="1.3" />
        <rect x="4.4" y="-35" width="2.6" height="17" rx="1.3" />
        <path d="M-7 -20 H7 V-16 Q7 -8 0 -6 Q-7 -8 -7 -16 Z" />
        <rect x="-2.8" y="-7" width="5.6" height="42" rx="2.8" />
      </g>
      <g fill="currentColor" transform="matrix(1 0 0.25 0.38 111 100)">
        <path d="M-3 -35 Q6.5 -28 5 -4 H-3 Z" />
        <rect x="-3" y="-4" width="6" height="39" rx="3" />
      </g>
      <ellipse cx="60" cy="100" rx="6" ry="1.8" fill="var(--primary)" />
      <path d="M60 99 C60 99 36 66 36 42 A24 24 0 1 1 84 42 C84 66 60 99 60 99 Z" fill="currentColor" />
      <circle cx="60" cy="42" r="16.5" fill="var(--primary)" />
      <polyline points="51.5,42.5 57.5,48.5 68.5,35.5" fill="none" stroke="var(--primary-foreground)" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
