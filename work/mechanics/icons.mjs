const icons={
  prev:'M15 5L8 12L15 19',next:'M9 5L16 12L9 19',down:'M5 9L12 16L19 9',
  save:'M4 3H16L21 8V21H3V3Z M8 3V9H16V3 M7 21V14H17V21',
  folder:'M3 10V5H9L12 8H20V11 M2 11H22L20 20H4Z',
  help:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M9 9C9 5 16 5 15 10C15 12 12 12 12 14 M12 17V17.2',
  x:'M6 6L18 18M18 6L6 18',
  hand:'M7 13V7A1.7 1.7 0 0 1 10.4 7V12 M10.4 12V4A1.7 1.7 0 0 1 13.8 4V12 M13.8 12V6A1.7 1.7 0 0 1 17.2 6V13 M17.2 13V9A1.7 1.7 0 0 1 20.6 9V15C20 20 18 22 13.5 22C11 22 9 21.5 7.5 19.6L3 13Q1.7 10 5.2 11.2L7 13Z',
  pencil:'M4 16L16 4Q18 2 20 4Q22 6 20 8L8 20L3 21Z M14 6L18 10M4 16L8 20',
  hole:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  focus:'M4 9V4H9 M15 4H20V9 M20 15V20H15 M9 20H4V15 M9 12H15 M12 9V15',
  sliders:'M3 6H8 M12 6H21 M3 12H15 M19 12H21 M3 18H5 M9 18H21 M8 4H12V8H8Z M15 10H19V14H15Z M5 16H9V20H5Z',
  play:'M6 4L19 12L6 20Z',pause:'M8 5V19M16 5V19',step:'M4 5L15 12L4 19ZM19 5V19',
  reset:'M3 11A9 9 0 1 1 6 19 M3 5V11H9',list:'M8 6H21M8 12H21M8 18H21M3 6H4M3 12H4M3 18H4',
  edit:'M20 14V20H4V4H10 M9 12L18 3L21 6L12 15H9Z',
  link:'M11 7L14 4A4.25 4.25 0 0 1 20 10L17 13 M13 17L10 20A4.25 4.25 0 0 1 4 14L7 11 M8 16L16 8',
  loose:'M4 14L6 12 M10 18L8 20A4 4 0 1 1 3 14 M17 11L20 8A4 4 0 1 0 14 3L11 6 M3 5L7 9 M20 19L16 15',
  bolt:'M14 2L4 14H11L10 22L20 10H13Z',
  arrow:'M5 12H20M13 5L20 12L13 19',plus:'M12 5V19M5 12H19'
}
export function icon(id){
  return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill="'+(id==='play'?'currentColor':'none')+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>'
}
export function paintIcons(el=document){
  for(const node of el.querySelectorAll('[data-icon]'))node.innerHTML=icon(node.dataset.icon)
}
