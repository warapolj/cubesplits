const SVG = 'http://www.w3.org/2000/svg';

function build(node, props, children) {
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'vars') for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
    else if (key === 'value' || key === 'selected') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

// Text always goes in as text nodes, so session names cannot inject markup.
export const h = (tag, props, ...children) => build(document.createElement(tag), props, children);
export const svg = (tag, props, ...children) => build(document.createElementNS(SVG, tag), props, children);

// Segmented control built from radio buttons, so arrow keys work.
export function segmented({ name, label, options, value, onpick }) {
  return h('fieldset', { class: 'segmented' },
    h('legend', {}, label),
    h('div', { class: 'segments' }, options.map(([v, text, disabled]) =>
      h('label', {},
        h('input', { type: 'radio', name, value: String(v), checked: v === value, disabled, onchange: () => onpick(v) }),
        h('span', {}, text)))));
}
