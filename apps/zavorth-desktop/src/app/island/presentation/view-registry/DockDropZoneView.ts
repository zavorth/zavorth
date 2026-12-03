import {
  clearChildren,
  createElement,
  createSvgIcon,
} from '../components/ElementBuilder';
import { DOCK_ICON_PATHS } from '../components/DockIcons';

function createDashedDropBorder(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svgEl = document.createElementNS(ns, 'svg');
  svgEl.setAttribute('class', 'z-dock-drop-frame');
  svgEl.setAttribute('preserveAspectRatio', 'none');

  const rectEl = document.createElementNS(ns, 'rect');
  rectEl.setAttribute('x', '0.75');
  rectEl.setAttribute('y', '0.75');
  rectEl.setAttribute('width', 'calc(100% - 1.5px)');
  rectEl.setAttribute('height', 'calc(100% - 1.5px)');
  rectEl.setAttribute('rx', '20');
  rectEl.setAttribute('fill', 'none');
  rectEl.setAttribute('stroke-width', '1.5');
  rectEl.setAttribute('stroke-dasharray', '6 5');

  svgEl.append(rectEl);
  return svgEl;
}

export interface DockDropZoneViewHost {
  element: HTMLElement;
  sync(isDragOver: boolean): void;
}

export function buildDockDropZoneView(): DockDropZoneViewHost {
  const borderFrame = createDashedDropBorder();
  const promptTitle = createElement('div', {
    class: 'z-dock-drop-title',
    text: 'Drop files to ingest into active Zavorth session',
  });
  const formatTags = createElement(
    'div',
    { class: 'z-dock-drop-tags' },
    ...['Code', 'Docs', 'AST', 'Config'].map((tag) => createElement('span', { text: tag })),
  );
  const dropBody = createElement(
    'div',
    { class: 'z-dock-drop-body', style: 'padding-left: 118px;' },
    promptTitle,
    formatTags,
  );
  const dropCard = createElement('div', { class: 'z-dock-card z-dock-card--drop' }, borderFrame, dropBody);
  const viewRoot = createElement('div', { class: 'z-dock-view' }, dropCard);

  return {
    element: viewRoot,
    sync(isDragOver: boolean): void {
      dropCard.classList.toggle('is-over', isDragOver);
    },
  };
}

export interface DockIngestingViewHost {
  element: HTMLElement;
  sync(fileName: string, progressFraction: number): void;
}

export function buildDockIngestingView(): DockIngestingViewHost {
  const nameLabel = createElement('span', { class: 'z-dock-up-name' });
  const percentLabel = createElement('span', { class: 'z-dock-up-pct' });
  const progressFill = createElement('div', { class: 'z-dock-up-fill' });
  const progressGlow = createElement('div', { class: 'z-dock-up-glow' });

  const progressTrack = createElement('div', { class: 'z-dock-up-track' }, progressFill, progressGlow);
  const statusRow = createElement('div', { class: 'z-dock-up-row' }, nameLabel, percentLabel);
  const card = createElement('div', { class: 'z-dock-card z-dock-card--upload' }, statusRow, progressTrack);
  const viewRoot = createElement('div', { class: 'z-dock-view' }, card);

  return {
    element: viewRoot,
    sync(fileName: string, progressFraction: number): void {
      const isCompleted = progressFraction >= 0.999;
      const percentageInt = Math.round(progressFraction * 100);

      clearChildren(nameLabel);
      if (isCompleted) {
        const checkIcon = createSvgIcon(DOCK_ICON_PATHS.check, 11, { strokeWidth: 2.4 });
        checkIcon.style.display = 'inline-block';
        checkIcon.style.marginRight = '5px';
        checkIcon.style.verticalAlign = '-2px';
        nameLabel.append(checkIcon, document.createTextNode(fileName));
      } else {
        nameLabel.textContent = `Ingesting ${fileName}`;
      }
      nameLabel.classList.toggle('is-complete', isCompleted);
      percentLabel.textContent = isCompleted ? '' : `${percentageInt} %`;

      const widthPixels = progressFraction * 526;
      progressFill.style.width = `${widthPixels}px`;
      progressGlow.style.transform = `translateX(${Math.max(0, widthPixels - 14)}px)`;
      progressGlow.style.opacity = progressFraction > 0.01 ? '1' : '0';
      card.classList.toggle('is-complete', isCompleted);
    },
  };
}

export interface DockChooseActionViewHost {
  element: HTMLElement;
  sync(fileName: string): void;
}

export function buildDockChooseActionView(
  onAnalyzeFile: () => void,
  onDismiss: () => void,
): DockChooseActionViewHost {
  const titleElement = createElement('div', { class: 'z-dock-choose-title' });
  const subtitleElement = createElement('div', {
    class: 'z-dock-choose-sub',
    text: 'What do you want to do with this payload?',
  });
  const actionsRow = createElement(
    'div',
    { class: 'z-dock-choose-actions' },
    createElement('button', {
      class: 'z-dock-btn z-dock-btn--primary',
      text: 'Analyze file',
      onclick: onAnalyzeFile,
    }),
    createElement('button', {
      class: 'z-dock-btn z-dock-btn--secondary',
      text: 'Done',
      onclick: onDismiss,
    }),
  );

  const containerStack = createElement(
    'div',
    { class: 'z-dock-choose-stack' },
    titleElement,
    subtitleElement,
    actionsRow,
  );
  const card = createElement('div', { class: 'z-dock-card z-dock-card--choose' }, containerStack);
  const viewRoot = createElement('div', { class: 'z-dock-view' }, card);

  return {
    element: viewRoot,
    sync(fileName: string): void {
      clearChildren(titleElement);
      titleElement.append(
        createElement('b', { text: fileName }),
        document.createTextNode(' is ingested.'),
      );
    },
  };
}
