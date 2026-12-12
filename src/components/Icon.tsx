const paths = {
  arrowLeft: 'M13 8H3m4-4L3 8l4 4',
  arrowRight: 'M3 8h10M9 4l4 4-4 4',
  clipboard: 'M5.5 3H4a1 1 0 0 0-1 1v10h10V4a1 1 0 0 0-1-1h-1.5m-5 0V1.5h5V5h-5V3Zm.25 6 1.5 1.5 3-3',
  close: 'm4.5 4.5 7 7m0-7-7 7',
  code: 'm5.5 4.5-3.5 3.5 3.5 3.5m5-7 3.5 3.5-3.5 3.5',
  copy: 'M5 5h8.5v9H5zM10.5 2H2v9',
  image: 'M2 3h12v10H2zM2 11l3.5-3.5L8 10l2.5-2.5L14 11M6 6h.01',
  images: 'M5 5h9v9H5zM11 2H2v9m3 1 2.75-3L10 11l1.5-1.5L14 12M8 8h.01',
  link: 'm6.5 7.5 3-3m-5 2.5-2 2a2.5 2.5 0 0 0 3.5 3.5l2-2m-.5-5 2-2A2.5 2.5 0 0 1 13 7l-2 2',
  minimize: 'M4 8h8',
  pin: 'M6 2.5h4l-.5 5L12 10H4l2.5-2.5L6 2.5ZM8 10v3.5',
  refresh: 'M13 6.5A5.25 5.25 0 1 0 13 10m0-7v3.5H9.5',
  trash: 'M3 4.5h10M6 4.5V2.5h4v2m-5.5 0 .75 9h5.5l.75-9M7 7v4m2-4v4',
} as const;

const Icon = ({ name, className }: { name: keyof typeof paths; className?: string }) => (
  <svg className={className} viewBox="0 0 16 16" width="16" height="16" fill="none"
    stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round"
    aria-hidden="true" focusable="false">
    <path d={paths[name]} />
  </svg>
);

export default Icon;
