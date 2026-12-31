// All glyphs use the same 24-unit strokes so buttons keep the same optical weight at touch sizes.
const paths = {
  cabinet:'M3 5h18v14H3zM3 12h18M10 8.5h4M10 15.5h4',
  down:'m6 9 6 6 6-6',
  save:'M4 3h12l5 5v13H3V3h1m3 0v7h9V3m-9 18v-7h10v7m-4-14V5',
  folder:'M3 18V4h7l3 3h7v3M3 20l2-10h17l-2 10H3Z',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2.2c-1.3 1-2 1.3-2 2.8m0 3v.1',
  camera:'M12 2 22 7.5v9L12 22 2 16.5v-9L12 2ZM2 7.5 12 13l10-5.5M12 13v9M7 5l10 5.5',
  layers:'M2 7 12 2l10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5',
  hand:'M7 12V6a1.65 1.65 0 1 1 3.3 0v5-7a1.65 1.65 0 1 1 3.3 0v7-5a1.65 1.65 0 1 1 3.3 0v6-3a1.65 1.65 0 1 1 3.3 0v6q0 7-7 7-3 0-5.7-3L3 13a1.8 1.8 0 0 1 2.5-2.5L7 12Z',
  parts:'m5 3 4 2v5l-4 2-4-2V5zM1 5l4 2 4-2M5 7v5m14-9 4 2v5l-4 2-4-2V5zM15 5l4 2 4-2m-4 2v5m-7 1 4 2v5l-4 2-4-2v-5zM8 15l4 2 4-2m-4 2v5',
  fire:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 1v6m0 10v6M1 12h6m10 0h6m-10 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  close:'M5 5l14 14M5 19 19 5',
  find:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  chart:'M3 3v18h18M7 16v-4m5 4V5m5 11V9',
  focus:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6m13-3a4 4 0 1 0-8 0 4 4 0 1 0 8 0Z',
  eye:'M2 12q10-16 20 0-10 16-20 0Zm13 0a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z',
  out:'M3 14v6h18v-6M12 15V3M7 8l5-5 5 5',
  in:'M3 14v6h18v-6M12 3v12m-5-5 5 5 5-5',
  stop:'M5 5h14v14H5Z',
  step:'M5 4v16l11-8L5 4Zm14 0v16',
  pause:'M7 4v16M17 4v16',
  play:'M6 4v16l13-8L6 4Z',
  reset:'M4 4v6h6m-6 0a8.5 8.5 0 1 1 1 7',
  log:'M5 3h14v18H5V3Zm4 5h6m-6 4h6m-6 4h3',
  check:'m4 12 5 5L20 6'
}

export function icon(name) {
  return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>'
}