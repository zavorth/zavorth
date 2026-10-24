import { useStore } from '@nanostores/react'
import { type CSSProperties, Fragment, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'

import { TITLEBAR_HEIGHT } from '@/app/shell/titlebar'
import { ActionsContextMenu, type MenuKit, renderActionItem } from '@/components/ui/actions-menu'
import { Codicon } from '@/components/ui/codicon'
import { DecodeText } from '@/components/ui/decode-text'
import { DROP_SHEET_BLUR_CLASS, DROP_SHEET_CLASS } from '@/components/ui/drop-affordance'
import {
  PANE_TAB_STRIP_LINE_LEFT,
  PANE_TAB_STRIP_LINE_RIGHT,
  PaneStripGlyph,
  PaneTab,
  paneTabCloseItems,
  PaneTabLabel,
  PaneTabStrip
} from '@/components/ui/pane-tab'
import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { useContributions } from '@/contrib/react/use-contributions'
import { useI18n } from '@/i18n'
import { useKeybindHint } from '@/lib/keybinds/use-keybind-hint'
import { cn } from '@/lib/utils'
import { closeAllOpenSessionTiles } from '@/store/session-states'

import { $layoutEditMode } from '../../edit-mode'
import { useWindowControlsOverlap } from '../../geometry'
import { emptyPaneLifecycleState, reconcilePaneLifecycle } from '../../pane-lifecycle'
import { hiddenPaneProps, PaneGroupContext, PaneLifecycleContext, PaneVisibleContext } from '../../pane-visibility'
import {
  $workspaceMode,
  $workspaceOwnerKey,
  rememberActivePane,
  resolveRememberedActivePane,
  workspaceScopeKey
} from '../../workspace-scope'
import type { DropPosition, GroupNode } from '../model'
import {
  $dropHint,
  $hiddenTreePanes,
  $mainTileZoneCount,
  $narrowViewport,
  $newSessionTabAction,
  $panesWithCloser,
  $treeDragging,
  $treePaneEpochs,
  activateTreePane,
  closeAllTreeTabs,
  closeOtherTreeTabs,
  closeTabPane,
  closeTreeTabsToRight,
  collapseTreePane,
  hideOnlyZoneTabs,
  hostsSessionDropTarget,
  isCollapsePane,
  isSessionStripPane,
  NEW_SESSION_DRAG,
  noteActiveTreeGroup,
  reloadTreePane,
  restoreTreePane,
  SESSION_TILE_DRAG,
  setStripTabHidden,
  setTreeGroupMinimized,
  setTreeGroupTabStrip,
  treeTabCloseTargets
} from '../store'
import { TabKeyHint } from '../tab-key-hints'
import {
  $tabSelection,
  clearTabSelection,
  isToggleSelectClick,
  selectionFor,
  selectTabRange,
  toggleTabSelected
} from '../tab-selection'

import { startPaneDrag } from './drag-session'
import { usePanelTitlebar } from './panel-titlebar'
import { tabStripVisibleForZone } from './strip-visibility'
import { useActiveTabVisible } from './tab-strip-scroll'
import { paneChrome } from './track-model'

function ZoneMenu({
  children,
  closable,
  minimizable = true,
  minimized,
  nodeId,
  stripVisible,
  tabMenuPrefix,
  targetPane
}: {
  children: ReactNode
  closable?: () => string | undefined
  minimizable?: boolean
  minimized?: boolean
  nodeId: string
  stripVisible?: boolean
  tabMenuPrefix?: (kit: MenuKit) => ReactNode
  targetPane: () => string
}) {
  const { t } = useI18n()
  const toggleKeyHint = useKeybindHint('view.toggleTabStrip')

  const buildMenuItems = (kit: MenuKit) => {
    const paneId = closable?.()
    const targetId = targetPane()
    const prefixNode = tabMenuPrefix?.(kit)

    return (
      <>
        {prefixNode}
        {prefixNode ? <kit.Separator /> : null}
        {renderActionItem(kit, {
          icon: 'refresh',
          label: t.zones.reload,
          onSelect: () => reloadTreePane(targetId)
        })}
        <kit.Separator />
        {paneTabCloseItems(kit, {
          counts: treeTabCloseTargets(targetId),
          onClose: paneId !== undefined ? () => closeTabPane(paneId) : undefined,
          onCloseAll: () => {
            closeAllOpenSessionTiles(targetId)
            closeAllTreeTabs(targetId)
          },
          onCloseOthers: () => closeOtherTreeTabs(targetId),
          onCloseToRight: () => closeTreeTabsToRight(targetId)
        })}
        {(() => {
          const hideOnlyTabs = hideOnlyZoneTabs(nodeId)
          if (hideOnlyTabs.length === 0) {
            return null
          }

          return (
            <>
              <kit.Separator />
              {hideOnlyTabs.map(tab =>
                renderActionItem(kit, {
                  icon: tab.hidden ? 'eye' : 'eye-closed',
                  key: `strip-tab-${tab.id}`,
                  label: tab.hidden ? t.zones.showStripTab(tab.title) : t.zones.hideStripTab(tab.title),
                  onSelect: () => setStripTabHidden(tab.id, !tab.hidden)
                })
              )}
            </>
          )
        })()}
        <kit.Separator />
        {renderActionItem(kit, {
          icon: stripVisible ? 'eye-closed' : 'eye',
          key: 'zone-tabstrip',
          label: (
            <>
              <span className="whitespace-nowrap">{stripVisible ? t.zones.hideTabStrip : t.zones.showTabStrip}</span>
              {toggleKeyHint && <span className="ml-auto pl-2 text-(--ui-text-quaternary)">{toggleKeyHint}</span>}
            </>
          ),
          onSelect: () => setTreeGroupTabStrip(nodeId, stripVisible ? 'never' : 'always')
        })}
        {minimizable &&
          renderActionItem(kit, {
            icon: minimized ? 'chevron-up' : 'chevron-down',
            label: minimized ? t.zones.restore : t.zones.minimize,
            onSelect: () => setTreeGroupMinimized(nodeId, !minimized)
          })}
      </>
    )
  }

  return (
    <ActionsContextMenu contentClassName="w-40" items={buildMenuItems}>
      {children}
    </ActionsContextMenu>
  )
}

export function TreeGroup({
  node,
  parentAxis,
  railSide = 'left',
  topEdge = false
}: {
  node: GroupNode
  parentAxis?: 'column' | 'row'
  railSide?: 'left' | 'right'
  topEdge?: boolean
  leftEdge?: boolean
  rightEdge?: boolean
}) {
  const { t } = useI18n()
  const containerElementRef = useRef<HTMLDivElement>(null)
  const tabStripElementRef = useRef<HTMLDivElement>(null)
  const tabsListElementRef = useRef<HTMLDivElement>(null)

  const isTabsBelowNativeChrome = usePanelTitlebar(containerElementRef, topEdge, Boolean(node.minimized))
  const isTabsEmbeddedInTitlebar = topEdge && !isTabsBelowNativeChrome
  const [contextMenuTargetPane, setContextMenuTargetPane] = useState<string | undefined>(undefined)

  const registeredPanes = useContributions('panes')
  const activeDraggingPane = useStore($treeDragging)
  const isLayoutEditActive = useStore($layoutEditMode)
  const windowControlsPadding = useWindowControlsOverlap(containerElementRef, !topEdge)

  const hiddenPanesSet = useStore($hiddenTreePanes)
  const isViewportNarrow = useStore($narrowViewport)
  const totalMainTileZones = useStore($mainTileZoneCount)
  const currentWorkspaceMode = useStore($workspaceMode)
  const currentWorkspaceOwner = useStore($workspaceOwnerKey)
  const newSessionActionHandler = useStore($newSessionTabAction)
  const panesWithCustomCloser = useStore($panesWithCloser)
  const multiTabSelectionState = useStore($tabSelection)
  const paneEpochsCounter = useStore($treePaneEpochs)

  const lookupPaneContribution = (id: string) => registeredPanes.find(p => p.id === id)

  const isPaneRenderableInZone = (id: string): boolean =>
    Boolean(lookupPaneContribution(id)) &&
    (isLayoutEditActive || !hiddenPanesSet.has(id)) &&
    !(isViewportNarrow && paneChrome(lookupPaneContribution(id)).collapsible)

  const visiblePanesInGroup = node.panes.filter(isPaneRenderableInZone)
  const activeScopeMemoryKey = workspaceScopeKey(currentWorkspaceMode, currentWorkspaceOwner)

  const activePaneId = visiblePanesInGroup.includes(node.active)
    ? node.active
    : (resolveRememberedActivePane(activeScopeMemoryKey, visiblePanesInGroup) ?? visiblePanesInGroup[0] ?? '')

  const currentActivePaneContribution = lookupPaneContribution(activePaneId)
  const isZoneCompletelyEmpty = visiblePanesInGroup.length === 0

  const resolveOwnNewTabCreator = (id: string) => {
    const creatorFn = paneChrome(lookupPaneContribution(id)).newTab
    return creatorFn ? { label: t.zones.newTab, onSelect: creatorFn } : null
  }

  const activeNewTabAction =
    resolveOwnNewTabCreator(activePaneId) ??
    (visiblePanesInGroup.some(isSessionStripPane) && newSessionActionHandler
      ? { label: t.zones.newSessionTab, onSelect: newSessionActionHandler }
      : null) ??
    visiblePanesInGroup.map(resolveOwnNewTabCreator).find(Boolean) ??
    null

  useEffect(() => {
    if (activePaneId) {
      rememberActivePane(activeScopeMemoryKey, activePaneId)
    }
  }, [activePaneId, activeScopeMemoryKey])

  const lifecycleCacheRef = useRef(emptyPaneLifecycleState())

  if (!node.minimized && !isZoneCompletelyEmpty) {
    lifecycleCacheRef.current = reconcilePaneLifecycle(lifecycleCacheRef.current, {
      activeId: activePaneId,
      keepAlive: id => Boolean(paneChrome(lookupPaneContribution(id)).lifecycleKeepAlive),
      paneIds: visiblePanesInGroup
    })
  }

  const paneLifecycleEntries = lifecycleCacheRef.current.entries
  const activeRetainedPanes = visiblePanesInGroup.filter(
    id => paneLifecycleEntries[id] && paneLifecycleEntries[id].lifecycle !== 'parked'
  )

  const isTabStripVisible = tabStripVisibleForZone({
    active: activePaneId,
    isCollapsePane,
    mode: node.tabStrip,
    paneFor: lookupPaneContribution,
    shown: visiblePanesInGroup,
    siblingMainZone:
      totalMainTileZones > (visiblePanesInGroup.some(id => paneChrome(lookupPaneContribution(id)).placement === 'main') ? 1 : 0)
  })

  const isVerticalRailCollapsed = Boolean(node.minimized) && parentAxis === 'row' && !isZoneCompletelyEmpty
  const isHeaderBarVisible =
    !isZoneCompletelyEmpty && !isVerticalRailCollapsed && (Boolean(node.minimized) || isTabStripVisible)

  useActiveTabVisible(tabsListElementRef, activePaneId, {
    enabled: isHeaderBarVisible,
    last: visiblePanesInGroup[visiblePanesInGroup.length - 1] === activePaneId,
    tabCount: visiblePanesInGroup.length
  })

  const getTargetPaneId = () => contextMenuTargetPane ?? activePaneId

  const getClosablePaneId = () => {
    const targetId = getTargetPaneId()
    const chrome = paneChrome(lookupPaneContribution(targetId))
    return chrome.uncloseable || chrome.hideOnly ? undefined : targetId
  }

  const isGroupMinimizable = !visiblePanesInGroup.some(id => paneChrome(lookupPaneContribution(id)).uncloseable)

  const handleCloseTab = (paneId: string) => closeTabPane(paneId)

  const isTabClosable = (paneId: string) =>
    !paneChrome(lookupPaneContribution(paneId)).hideOnly &&
    (!paneChrome(lookupPaneContribution(paneId)).uncloseable || panesWithCustomCloser.has(paneId))

  const resolveTabDisplayTitle = (paneId: string) =>
    paneChrome(lookupPaneContribution(paneId)).tabTitle?.() ??
    lookupPaneContribution(paneId)?.title ??
    paneId

  const handleToggleGroupCollapse = () =>
    node.minimized ? restoreTreePane(activePaneId) : collapseTreePane(activePaneId)

  const zoneMenuProps = {
    closable: getClosablePaneId,
    minimizable: isGroupMinimizable,
    minimized: node.minimized,
    nodeId: node.id,
    stripVisible: isTabStripVisible,
    tabMenuPrefix: (kit: MenuKit) => paneChrome(lookupPaneContribution(getTargetPaneId())).tabMenuPrefix?.(kit),
    targetPane: getTargetPaneId
  }

  return (
    <div
      className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-(--ui-editor-surface-background)"
      data-tree-group={node.id}
      data-window-top={topEdge || undefined}
      data-zone-header={isHeaderBarVisible || undefined}
      onContextMenu={e => {
        setContextMenuTargetPane(
          (e.target as HTMLElement).closest('[data-tree-tab]')?.getAttribute('data-tree-tab') ?? undefined
        )
      }}
      ref={containerElementRef}
      style={
        windowControlsPadding
          ? { paddingTop: windowControlsPadding.y + windowControlsPadding.height }
          : topEdge && isVerticalRailCollapsed
            ? { paddingTop: TITLEBAR_HEIGHT }
            : undefined
      }
    >
      {windowControlsPadding && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 [-webkit-app-region:drag]"
          style={{
            height: windowControlsPadding.height,
            left: windowControlsPadding.x,
            top: windowControlsPadding.y,
            width: windowControlsPadding.width
          }}
        />
      )}

      {isVerticalRailCollapsed && (
        <ZoneMenu {...zoneMenuProps}>
          <div
            className={cn(
              'flex h-full min-h-7 w-7 min-w-7 shrink-0 cursor-pointer select-none flex-col items-stretch bg-(--ui-sidebar-surface-background)',
              railSide === 'right' ? PANE_TAB_STRIP_LINE_LEFT : PANE_TAB_STRIP_LINE_RIGHT
            )}
            onClick={() => restoreTreePane(activePaneId)}
            title={t.zones.restore}
          >
            <div
              className="flex min-h-0 flex-col overflow-y-auto [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              role="tablist"
            >
              {visiblePanesInGroup.map(paneId => {
                const canClose = isTabClosable(paneId)

                return (
                  <PaneTab
                    aria-selected={paneId === activePaneId}
                    data-tree-tab={paneId}
                    key={paneId}
                    onClick={event => {
                      event.stopPropagation()
                      restoreTreePane(paneId)
                    }}
                    onClose={canClose ? () => handleCloseTab(paneId) : undefined}
                    role="tab"
                    side={railSide}
                    vertical
                  >
                    <PaneTabLabel>{resolveTabDisplayTitle(paneId)}</PaneTabLabel>
                  </PaneTab>
                )
              })}
            </div>
          </div>
        </ZoneMenu>
      )}

      {(isHeaderBarVisible || (topEdge && !isVerticalRailCollapsed)) && (
        <div
          className="relative flex min-w-0 shrink-0 bg-(--ui-sidebar-surface-background)"
          data-panel-header=""
          style={
            topEdge
              ? { height: TITLEBAR_HEIGHT + (isTabsBelowNativeChrome && isHeaderBarVisible ? 28 : 0) }
              : undefined
          }
        >
          {topEdge && (
            <div aria-hidden="true" className="shrink-0" style={{ width: 'var(--panel-titlebar-left, 100%)' }} />
          )}
          {isHeaderBarVisible ? (
            <ZoneMenu {...zoneMenuProps}>
              <PaneTabStrip
                className={cn('flex-1', isTabsBelowNativeChrome && 'absolute inset-x-0 bottom-0')}
                data-zone-tabstrip={node.id}
                listRef={tabsListElementRef}
                onPointerDown={event => {
                  if (!isTabsEmbeddedInTitlebar) {
                    startPaneDrag(
                      activePaneId,
                      event,
                      node.minimized ? () => restoreTreePane(activePaneId) : undefined,
                      undefined,
                      currentActivePaneContribution?.title ?? activePaneId
                    )
                  }
                }}
                ref={tabStripElementRef}
                style={{
                  cursor: 'grab',
                  WebkitAppRegion: activeDraggingPane ? 'no-drag' : undefined
                } as CSSProperties}
                titlebar={isTabsEmbeddedInTitlebar}
                trailing={
                  <>
                    {isGroupMinimizable && (
                      <button
                        aria-label={node.minimized ? t.zones.restore : t.zones.minimize}
                        className="mx-1 grid size-5 shrink-0 place-items-center self-center [-webkit-app-region:no-drag] rounded-md text-(--ui-text-tertiary) opacity-0 transition-opacity hover:bg-(--ui-control-hover-background) hover:text-foreground focus-visible:opacity-100 group-hover/pane-header:opacity-100"
                        onClick={handleToggleGroupCollapse}
                        onPointerDown={e => e.stopPropagation()}
                        type="button"
                      >
                        <Codicon name={node.minimized ? 'chevron-up' : 'chevron-down'} size="0.75rem" />
                      </button>
                    )}
                    <StripDropCaret groupId={node.id} stripRef={tabStripElementRef} />
                  </>
                }
              >
                {visiblePanesInGroup.map((paneId, index) => {
                  const isCurrentActiveTab = paneId === activePaneId && !node.minimized
                  const chrome = paneChrome(lookupPaneContribution(paneId))
                  const canCloseTab = isTabClosable(paneId)
                  const tabTitleText = lookupPaneContribution(paneId)?.title ?? paneId
                  const isTabSelectedInGroup =
                    multiTabSelectionState?.groupId === node.id && multiTabSelectionState.ids.has(paneId)

                  const tabComponent = (
                    <PaneTab
                      active={isCurrentActiveTab}
                      aria-selected={isCurrentActiveTab}
                      data-tree-tab={paneId}
                      key={paneId}
                      onClose={canCloseTab ? () => handleCloseTab(paneId) : undefined}
                      onPointerDown={e => {
                        if (e.button === 0 && e.shiftKey) {
                          e.preventDefault()
                          e.stopPropagation()
                          selectTabRange(node.id, visiblePanesInGroup, paneId, activePaneId)
                          return
                        }

                        if (isToggleSelectClick(e)) {
                          e.preventDefault()
                          e.stopPropagation()
                          toggleTabSelected(node.id, paneId, activePaneId)
                          return
                        }

                        const handleSingleTap = () => {
                          clearTabSelection()
                          if (node.minimized) {
                            restoreTreePane(paneId)
                          }
                          activateTreePane(node.id, paneId)
                        }

                        if (e.button === 0) {
                          e.preventDefault()
                          e.stopPropagation()
                        }

                        const currentMultiDrag = selectionFor(node.id, visiblePanesInGroup, paneId)
                        if (currentMultiDrag) {
                          startPaneDrag(
                            paneId,
                            e,
                            handleSingleTap,
                            tabStripElementRef.current ? { groupId: node.id, strip: tabStripElementRef.current } : undefined,
                            t.zones.tabCount(currentMultiDrag.length),
                            currentMultiDrag
                          )
                          return
                        }

                        if (!chrome.tabDrag?.(e, handleSingleTap)) {
                          startPaneDrag(
                            paneId,
                            e,
                            handleSingleTap,
                            tabStripElementRef.current ? { groupId: node.id, strip: tabStripElementRef.current } : undefined,
                            tabTitleText
                          )
                        }
                      }}
                      role="tab"
                      selected={isTabSelectedInGroup}
                      style={{ cursor: 'grab' }}
                    >
                      {chrome.tabLead ? (
                        <span className="ml-2 -mr-1 flex shrink-0 items-center">
                          <TabKeyHint groupId={node.id} slot={index + 1}>
                            {chrome.tabLead()}
                          </TabKeyHint>
                        </span>
                      ) : null}
                      <PaneTabLabel>{resolveTabDisplayTitle(paneId)}</PaneTabLabel>
                    </PaneTab>
                  )

                  return (
                    <Fragment key={paneId}>
                      {chrome.tabWrap ? chrome.tabWrap(tabComponent) : tabComponent}
                    </Fragment>
                  )
                })}

                {activeNewTabAction && !node.minimized && (
                  <span
                    className="flex shrink-0 items-center [-webkit-app-region:no-drag]"
                    onPointerDownCapture={() => noteActiveTreeGroup(node.id)}
                  >
                    <PaneStripGlyph
                      icon={<Codicon name="add" size="0.8125rem" />}
                      label={activeNewTabAction.label}
                      onSelect={activeNewTabAction.onSelect}
                    />
                  </span>
                )}
              </PaneTabStrip>
            </ZoneMenu>
          ) : null}
          {topEdge && (!isHeaderBarVisible || isTabsBelowNativeChrome) && (
            <div
              className="min-w-0 flex-1 self-start [-webkit-app-region:drag]"
              data-window-drag-handle=""
              style={{ height: TITLEBAR_HEIGHT }}
            />
          )}
          {topEdge && (
            <div aria-hidden="true" className="shrink-0" style={{ width: 'var(--panel-titlebar-right, 0px)' }} />
          )}
        </div>
      )}

      {!node.minimized && (
        <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          {isZoneCompletelyEmpty ? (
            <div className="grid h-full place-items-center">
              <DecodeText className="text-(--ui-text-quaternary)" cursor prefix={1} text="ZAVORTH" />
            </div>
          ) : (
            activeRetainedPanes.map(paneId => {
              const currentPane = lookupPaneContribution(paneId)
              const isSelectedPaneActive = paneId === activePaneId

              return (
                <div
                  aria-hidden={!isSelectedPaneActive || undefined}
                  className={cn(
                    'absolute inset-0 overflow-auto',
                    !isSelectedPaneActive && 'pointer-events-none invisible'
                  )}
                  key={paneId}
                  {...hiddenPaneProps(!isSelectedPaneActive)}
                >
                  {currentPane?.render ? (
                    <PaneGroupContext.Provider value={node.id}>
                      <PaneLifecycleContext.Provider value={paneLifecycleEntries[paneId]?.lifecycle ?? 'visible'}>
                        <PaneVisibleContext.Provider value={isSelectedPaneActive}>
                          <ContribBoundary id={currentPane.id} key={paneEpochsCounter[paneId] ?? 0}>
                            <ContribRender render={currentPane.render} />
                          </ContribBoundary>
                        </PaneVisibleContext.Provider>
                      </PaneLifecycleContext.Provider>
                    </PaneGroupContext.Provider>
                  ) : (
                    isSelectedPaneActive && (
                      <div className="p-3 font-mono text-[11px] text-(--ui-text-quaternary)">
                        {t.zones.missingPane(paneId)}
                      </div>
                    )
                  )}
                </div>
              )
            })
          )}
        </div>
      )}

      {isLayoutEditActive && !activeDraggingPane && !isZoneCompletelyEmpty && !node.minimized && (
        <ZoneMenu {...zoneMenuProps}>
          <div
            className="absolute inset-x-0 bottom-0 z-50 flex cursor-grab items-center justify-center outline-1 -outline-offset-2 outline-dashed backdrop-blur-[2px]"
            onPointerDown={e =>
              startPaneDrag(
                activePaneId,
                e,
                undefined,
                undefined,
                currentActivePaneContribution?.title ?? activePaneId
              )
            }
            style={{
              top: topEdge
                ? TITLEBAR_HEIGHT + (isTabsBelowNativeChrome && isHeaderBarVisible ? 28 : 0)
                : isHeaderBarVisible
                  ? 28
                  : 0,
              background:
                'color-mix(in srgb, var(--ui-accent) 6%, color-mix(in srgb, var(--ui-bg-chrome) 55%, transparent))',
              outlineColor: 'color-mix(in srgb, var(--ui-accent) 55%, transparent)'
            }}
          >
            <span className="flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md border border-(--ui-stroke-secondary) bg-popover px-2 py-1 text-[0.64rem] font-semibold uppercase tracking-[0.16em] text-(--ui-text-secondary)">
              <Codicon className="shrink-0" name="gripper" size="0.8125rem" />
              <span className="min-w-0 truncate">{currentActivePaneContribution?.title ?? activePaneId}</span>
            </span>
          </div>
        </ZoneMenu>
      )}

      <ZoneDropOverlay node={node} />
    </div>
  )
}

function StripDropCaret({
  groupId,
  stripRef
}: {
  groupId: string
  stripRef: RefObject<HTMLDivElement | null>
}) {
  const currentDropHint = useStore($dropHint)
  const stripElement = stripRef.current
  const stackInfo = currentDropHint?.groupId === groupId ? currentDropHint.stack : undefined

  if (stackInfo === undefined || !stripElement) {
    return null
  }

  const allRenderedTabs = Array.from(stripElement.querySelectorAll<HTMLElement>('[data-tree-tab]'))
  const targetTabElement = stackInfo.before
    ? allRenderedTabs.find(el => el.dataset.treeTab === stackInfo.before)
    : allRenderedTabs.at(-1)

  if (!targetTabElement) {
    return null
  }

  const stripRect = stripElement.getBoundingClientRect()
  const targetRect = targetTabElement.getBoundingClientRect()
  const caretCoordinateX = (stackInfo.before ? targetRect.left : targetRect.right) - stripRect.left

  return (
    <span
      aria-hidden
      className="pointer-events-none absolute z-50 w-px -translate-x-1/2 bg-black dark:bg-white"
      style={{
        height: targetRect.height * 0.6,
        left: caretCoordinateX,
        top: targetRect.top - stripRect.top + targetRect.height * 0.2
      }}
    />
  )
}

const DROP_OVERLAY_ANIMATION_DURATION_MS = 80
const ZONE_REGION_PADDING_PX = 6

const ZONE_POSITION_INSETS: Record<DropPosition, CSSProperties> = {
  bottom: { bottom: ZONE_REGION_PADDING_PX, left: ZONE_REGION_PADDING_PX, right: ZONE_REGION_PADDING_PX, top: '50%' },
  center: { bottom: ZONE_REGION_PADDING_PX, left: ZONE_REGION_PADDING_PX, right: ZONE_REGION_PADDING_PX, top: ZONE_REGION_PADDING_PX },
  left: { bottom: ZONE_REGION_PADDING_PX, left: ZONE_REGION_PADDING_PX, right: '50%', top: ZONE_REGION_PADDING_PX },
  right: { bottom: ZONE_REGION_PADDING_PX, left: '50%', right: ZONE_REGION_PADDING_PX, top: ZONE_REGION_PADDING_PX },
  top: { bottom: '50%', left: ZONE_REGION_PADDING_PX, right: ZONE_REGION_PADDING_PX, top: ZONE_REGION_PADDING_PX }
}

function ZoneDropOverlay({ node }: { node: GroupNode }) {
  const activeDraggingIdentifier = useStore($treeDragging)
  const currentHint = useStore($dropHint)

  if (activeDraggingIdentifier === null) {
    return null
  }

  const isSessionDragType =
    activeDraggingIdentifier === SESSION_TILE_DRAG || activeDraggingIdentifier === NEW_SESSION_DRAG
  const isChatContainingZone = node.panes.some(isSessionStripPane)

  if (isSessionDragType && !hostsSessionDropTarget(node.panes)) {
    return null
  }

  const isCurrentGroupDragSource = node.panes.includes(activeDraggingIdentifier)

  if (isCurrentGroupDragSource && node.panes.length === 1) {
    return null
  }

  const isPrimaryTarget = currentHint?.groupId === node.id

  if (isPrimaryTarget && currentHint?.stack !== undefined) {
    return null
  }

  const isHighlightedInHint = currentHint?.groupIds?.includes(node.id) ?? false
  const isMultiZoneHighlighted = (currentHint?.groupIds?.length ?? 0) > 1
  const activePosition = isPrimaryTarget && !isMultiZoneHighlighted ? (currentHint?.pos ?? 'center') : 'center'
  const isCenterLinkedToChat = isSessionDragType && isPrimaryTarget && activePosition === 'center' && isChatContainingZone

  return (
    <div
      className="pointer-events-none absolute inset-0 z-40"
      style={{ animation: `zavorth-zone-fade ${DROP_OVERLAY_ANIMATION_DURATION_MS}ms linear both` }}
    >
      <div
        className={cn(
          DROP_SHEET_CLASS,
          'absolute transition-[top,right,bottom,left,background-color,border-color,opacity] duration-150 ease-out',
          isHighlightedInHint && !isCenterLinkedToChat && DROP_SHEET_BLUR_CLASS,
          isCenterLinkedToChat && 'opacity-0'
        )}
        style={{
          ...ZONE_POSITION_INSETS[activePosition],
          background: isHighlightedInHint
            ? 'color-mix(in srgb, var(--ui-accent) 18%, color-mix(in srgb, var(--dt-card) 55%, transparent))'
            : 'color-mix(in srgb, var(--ui-accent) 5%, color-mix(in srgb, var(--dt-card) 25%, transparent))',
          borderColor: `color-mix(in srgb, var(--ui-accent) ${isHighlightedInHint ? 75 : 28}%, transparent)`
        }}
      />
    </div>
  )
}
