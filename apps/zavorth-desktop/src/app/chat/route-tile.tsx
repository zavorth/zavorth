import { lazy, type ReactNode, Suspense } from 'react'

import { ContribBoundary, ContribRender } from '@/contrib/react/boundary'
import { useContributions } from '@/contrib/react/use-contributions'
import { $routeTiles, closeRouteTile, type RouteTile } from '@/store/route-tiles'

import { $routesVersion, ARTIFACTS_ROUTE, contributedRoutes, MESSAGING_ROUTE, ROUTES_AREA, SKILLS_ROUTE } from '../routes'

import { paneMirror } from './pane-mirror'

const SkillsView = lazy(async () => ({ default: (await import('../skills')).SkillsView }))
const MessagingView = lazy(async () => ({ default: (await import('../messaging')).MessagingView }))
const ArtifactsView = lazy(async () => ({ default: (await import('../artifacts')).ArtifactsView }))

const BUILTIN_PAGES: Record<string, { render: () => ReactNode; title: string }> = {
  [ARTIFACTS_ROUTE]: { render: () => <ArtifactsView />, title: 'Artifacts' },
  [MESSAGING_ROUTE]: { render: () => <MessagingView />, title: 'Messaging' },
  [SKILLS_ROUTE]: { render: () => <SkillsView />, title: 'Capabilities' }
}

const formatRoutePathTitle = (routePath: string): string =>
  routePath
    .replace(/^\/+/, '')
    .split(/[/-]/)
    .filter(Boolean)
    .map(token => token.charAt(0).toUpperCase() + token.slice(1))
    .join(' ') || routePath

function resolveRouteTitle(routePath: string): string {
  if (BUILTIN_PAGES[routePath]) {
    return BUILTIN_PAGES[routePath].title
  }

  const matchingRouteContribution = contributedRoutes().find(route => route.path === routePath)
  return matchingRouteContribution?.title ?? formatRoutePathTitle(routePath)
}

export function RouteTilePane({ path }: { path: string }) {
  const builtinPageConfig = BUILTIN_PAGES[path]
  const registeredRouteContributions = useContributions(ROUTES_AREA)
  const matchingCustomRoute = builtinPageConfig
    ? null
    : contributedRoutes(registeredRouteContributions).find(route => route.path === path)

  if (builtinPageConfig) {
    return (
      <ContribBoundary id={path}>
        <Suspense fallback={null}>
          <ContribRender render={builtinPageConfig.render} />
        </Suspense>
      </ContribBoundary>
    )
  }

  if (matchingCustomRoute) {
    return (
      <ContribBoundary id={path}>
        <ContribRender render={matchingCustomRoute.render} />
      </ContribBoundary>
    )
  }

  return (
    <div className="grid h-full place-items-center font-mono text-[11px] text-(--ui-text-quaternary)">
      no page at {path}
    </div>
  )
}

export const watchRouteTiles = paneMirror<RouteTile>({
  also: [$routesVersion],
  close: closeRouteTile,
  dir: tile => tile.dir,
  key: tile => tile.path,
  minWidth: '22rem',
  prefix: 'route-tile',
  render: path => <RouteTilePane path={path} />,
  source: $routeTiles,
  title: resolveRouteTitle
})
