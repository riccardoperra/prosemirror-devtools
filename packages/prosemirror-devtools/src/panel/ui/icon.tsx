import type { JSX } from 'solid-js'

const paths = {
  chevronDown: 'm6 9 6 6 6-6',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  inspect:
    'M12 3H5a2 2 0 0 0-2 2v7M3 16v3a2 2 0 0 0 2 2h3M16 3h3a2 2 0 0 1 2 2v3M10 10l11 4-5 2-2 5z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
  moon: 'M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4',
  trash: 'M3 6h18M9 6V3h6v3m-10 0 1 14h12l1-14m-9 4v6m4-6v6',
  document: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  timeline: 'M4 10a8 8 0 1 1 1.8 7M4 5v5h5m3-3v5l3 2',
  snapshots: 'M3 7h5l2-3h4l2 3h5v13H3zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  performance: 'M2 12h5l3-9 4 18 3-9h5',
  plugins:
    'M4 4h6a2.5 2.5 0 1 1 5 0h5v6a2.5 2.5 0 0 0 0 5v5h-6a2.5 2.5 0 0 0-5 0H4v-6a2.5 2.5 0 1 0 0-5z',
  context: 'M8 3H4v18h4m8-18h4v18h-4M9 9l-3 3 3 3m6-6 3 3-3 3',
  extension: 'M8 7 3 12l5 5m8-10 5 5-5 5M14 4l-4 16',
  logo: 'm3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4'
}

export function Icon(props: { name: keyof typeof paths }): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d={paths[props.name]} />
    </svg>
  )
}

export function SectionIcon(props: { group: string }): JSX.Element {
  const name = () => {
    switch (props.group) {
      case 'document':
      case 'timeline':
      case 'snapshots':
      case 'performance':
      case 'plugins':
      case 'context':
        return props.group
      default:
        return 'extension' as const
    }
  }
  return <Icon name={name()} />
}
