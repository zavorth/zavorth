type ElementAttributes = Record<string, string | number | boolean | EventListener | undefined>;
type ElementChildNode = Node | string | null | undefined | false;

export function createElement<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  attributes: ElementAttributes = {},
  ...children: ElementChildNode[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tagName);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') {
      element.className = String(value);
    } else if (key === 'text') {
      element.textContent = String(value);
    } else if (key === 'html') {
      element.innerHTML = String(value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      element.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (key === 'style') {
      element.setAttribute('style', String(value));
    } else {
      element.setAttribute(key, value === true ? '' : String(value));
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    element.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }

  return element;
}

export function createSvgIcon(
  svgPathData: string,
  sizePixels = 14,
  options: { fill?: string; strokeWidth?: number } = {},
): SVGSVGElement {
  const svgElement = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svgElement.setAttribute('viewBox', '0 0 24 24');
  svgElement.setAttribute('width', String(sizePixels));
  svgElement.setAttribute('height', String(sizePixels));
  svgElement.setAttribute('aria-hidden', 'true');

  const pathElement = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  pathElement.setAttribute('d', svgPathData);

  if (options.strokeWidth) {
    pathElement.setAttribute('fill', 'none');
    pathElement.setAttribute('stroke', 'currentColor');
    pathElement.setAttribute('stroke-width', String(options.strokeWidth));
    pathElement.setAttribute('stroke-linecap', 'round');
    pathElement.setAttribute('stroke-linejoin', 'round');
  } else {
    pathElement.setAttribute('fill', options.fill ?? 'currentColor');
  }

  svgElement.append(pathElement);
  return svgElement;
}

export function clearChildren(targetElement: Element): void {
  while (targetElement.firstChild) {
    targetElement.removeChild(targetElement.firstChild);
  }
}

export function createIndicatorDot(colorHex: string, sizePixels = 7): HTMLElement {
  return createElement('i', {
    class: 'z-dock-dot',
    style: `width:${sizePixels}px;height:${sizePixels}px;background:${colorHex};border-radius:50%;display:inline-block;flex:0 0 auto;`,
  });
}
