import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { BundleDetail } from './components/BundleDetail'
import { CardDetail } from './components/CardDetail'
import { CatalogList, GroupDetail } from './components/CatalogViews'
import { formatTimestamp } from './components/formatters'
import { SiteFooter, SiteHeader } from './components/SiteChrome'
import {
  applyAnnouncementSaleWindows,
  resolveGroupAnnouncementMetadata,
  type GroupAnnouncementMetadata,
} from './data/announcements'
import {
  loadAnnouncements,
  loadCatalog,
  loadMoreShopData,
  loadShopData,
} from './data/loaders'
import {
  indexBundlesByGroup,
  resolveBundles,
} from './data/bundles'
import { resolveGroupAvailability } from './data/shop'
import type { AnnouncementsData } from './types/announcements'
import type { Catalog, GroupAvailability, ShopProduct } from './types/catalog'

type Route =
  | { page: 'catalog'; pageNumber: number }
  | { page: 'group'; slug: string }
  | { page: 'card'; slug: string; oracleId: string }
  | { page: 'bundle'; productId: string }

type CatalogState =
  | { status: 'loading' }
  | { status: 'loaded'; catalog: Catalog }
  | { status: 'error'; message: string }

type ShopState =
  | { status: 'loading'; products: ShopProduct[] }
  | {
      status: 'loaded'
      products: ShopProduct[]
      source: 'live' | 'cache'
      cachedAt: string | null
      snapshotError?: string
      total: number
      nextOffset: number
      hasMore: boolean
      loadingMore: boolean
      loadMoreError?: string
    }
  | { status: 'error'; products: ShopProduct[]; message: string }

type AnnouncementsState =
  | { status: 'loading' }
  | { status: 'loaded'; announcements: AnnouncementsData }
  | { status: 'error'; message: string }

const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const parseHash = (hash: string): Route => {
  const path = hash.replace(/^#\/?/, '')
  const catalogPageMatch = path.match(/^page\/(\d+)$/)
  if (catalogPageMatch) {
    return {
      page: 'catalog',
      pageNumber: Math.max(1, Number(catalogPageMatch[1])),
    }
  }

  const cardMatch = path.match(/^group\/([^/]+)\/card\/([^/]+)$/)

  if (cardMatch) {
    return {
      page: 'card',
      slug: safeDecode(cardMatch[1]),
      oracleId: safeDecode(cardMatch[2]),
    }
  }

  const groupMatch = path.match(/^group\/([^/]+)$/)
  if (groupMatch) {
    return { page: 'group', slug: safeDecode(groupMatch[1]) }
  }

  const bundleMatch = path.match(/^bundle\/([^/]+)$/)
  if (bundleMatch) {
    return {
      page: 'bundle',
      productId: safeDecode(bundleMatch[1]),
    }
  }

  return { page: 'catalog', pageNumber: 1 }
}

const useHashRoute = () => {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))

  useEffect(() => {
    const handleHashChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return route
}

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback

function App() {
  const route = useHashRoute()
  const [catalogState, setCatalogState] = useState<CatalogState>({
    status: 'loading',
  })
  const [shopState, setShopState] = useState<ShopState>({
    status: 'loading',
    products: [],
  })
  const [announcementsState, setAnnouncementsState] =
    useState<AnnouncementsState>({ status: 'loading' })
  const [currentTime, setCurrentTime] = useState(() => new Date())

  useEffect(() => {
    let active = true

    loadCatalog()
      .then((catalog) => {
        if (active) {
          setCatalogState({ status: 'loaded', catalog })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setCatalogState({
            status: 'error',
            message: getErrorMessage(error, 'Catalog could not be loaded.'),
          })
        }
      })

    loadShopData()
      .then((result) => {
        if (active) {
          setShopState({
            status: 'loaded',
            ...result,
            loadingMore: false,
          })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setShopState({
            status: 'error',
            products: [],
            message: getErrorMessage(
              error,
              'Live and cached shop availability could not be loaded.',
            ),
          })
        }
      })

    loadAnnouncements()
      .then((announcements) => {
        if (active) {
          setAnnouncementsState({ status: 'loaded', announcements })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setAnnouncementsState({
            status: 'error',
            message: getErrorMessage(
              error,
              'Announcement release dates could not be loaded.',
            ),
          })
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const interval = window.setInterval(
      () => setCurrentTime(new Date()),
      1_000,
    )
    return () => window.clearInterval(interval)
  }, [])

  const catalog =
    catalogState.status === 'loaded' ? catalogState.catalog : null
  const selectedGroup = useMemo(() => {
    if (
      !catalog ||
      route.page === 'catalog' ||
      route.page === 'bundle'
    ) {
      return null
    }

    return catalog.groups.find((group) => group.slug === route.slug) ?? null
  }, [catalog, route])
  const bundles = useMemo(
    () =>
      catalog
        ? resolveBundles(catalog.groups, shopState.products)
        : [],
    [catalog, shopState.products],
  )
  const bundlesByGroupSlug = useMemo(
    () => indexBundlesByGroup(bundles),
    [bundles],
  )
  const selectedBundle = useMemo(
    () =>
      route.page === 'bundle'
        ? bundles.find(
            (bundle) => bundle.productId === route.productId,
          ) ?? null
        : null,
    [bundles, route],
  )
  const rawAvailabilityBySlug = useMemo<Record<string, GroupAvailability>>(
    () =>
      catalog
        ? resolveGroupAvailability(catalog.groups, shopState.products)
        : {},
    [catalog, shopState.products],
  )
  const announcementMetadataBySlug = useMemo<
    Record<string, GroupAnnouncementMetadata>
  >(
    () =>
      catalog && announcementsState.status === 'loaded'
        ? resolveGroupAnnouncementMetadata(
            catalog.groups,
            announcementsState.announcements,
          )
        : {},
    [announcementsState, catalog],
  )
  const availabilityBySlug = useMemo(
    () =>
      applyAnnouncementSaleWindows(
        rawAvailabilityBySlug,
        announcementMetadataBySlug,
        currentTime,
      ),
    [announcementMetadataBySlug, currentTime, rawAvailabilityBySlug],
  )

  const requestNextShopPage = async (): Promise<boolean> => {
    if (
      shopState.status !== 'loaded' ||
      shopState.source !== 'live' ||
      !shopState.hasMore ||
      shopState.loadingMore
    ) {
      return false
    }

    const offset = shopState.nextOffset
    setShopState({ ...shopState, loadingMore: true })

    try {
      const page = await loadMoreShopData(offset)
      setShopState((current) => {
        if (current.status !== 'loaded') {
          return current
        }

        const productsById = new Map(
          current.products.map((product) => [
            product.productId,
            product,
          ]),
        )
        for (const product of page.products) {
          productsById.set(product.productId, product)
        }

        return {
          ...current,
          products: [...productsById.values()],
          total: page.total,
          nextOffset: page.nextOffset,
          hasMore: page.hasMore,
          loadingMore: false,
          loadMoreError: undefined,
        }
      })
      return true
    } catch (error) {
      const message = getErrorMessage(
        error,
        'More store products could not be loaded.',
      )
      setShopState((current) =>
        current.status === 'loaded'
          ? {
              ...current,
              loadingMore: false,
              loadMoreError: message,
            }
          : current,
      )
      return false
    }
  }

  const mainContent = (() => {
    if (catalogState.status === 'loading') {
      return (
        <div className="state-panel page-state" role="status">
          <span className="loader" aria-hidden="true" />
          <h1>Loading the collection</h1>
          <p>Validating catalog and price-floor data.</p>
        </div>
      )
    }

    if (catalogState.status === 'error') {
      return (
        <div className="state-panel state-error page-state" role="alert">
          <p className="eyebrow">Catalog error</p>
          <h1>Collection data unavailable</h1>
          <p>{catalogState.message}</p>
        </div>
      )
    }

    const isMissingGroup =
      (route.page === 'group' || route.page === 'card') &&
      !selectedGroup
    const isMissingBundle =
      route.page === 'bundle' && !selectedBundle

    if (isMissingGroup || isMissingBundle) {
      return (
        <div className="state-panel page-state">
          <p className="eyebrow">Not found</p>
          <h1>That product is not in the catalog</h1>
          <a className="back-link" href="#/">
            Return to all drops
          </a>
        </div>
      )
    }

    if (route.page === 'bundle' && selectedBundle) {
      return <BundleDetail bundle={selectedBundle} />
    }

    if (route.page === 'card' && selectedGroup) {
      return (
        <CardDetail group={selectedGroup} oracleId={route.oracleId} />
      )
    }

    if (route.page === 'group' && selectedGroup) {
      return (
        <GroupDetail
          group={selectedGroup}
          availability={availabilityBySlug[selectedGroup.slug] ?? {
            nonfoil: 'out-of-stock',
            foil: 'out-of-stock',
          }}
          announcementMetadata={
            announcementMetadataBySlug[selectedGroup.slug]
          }
          bundles={bundlesByGroupSlug[selectedGroup.slug] ?? []}
          isShopLoading={shopState.status === 'loading'}
        />
      )
    }

    return (
      <CatalogList
        groups={catalogState.catalog.groups}
        availabilityBySlug={availabilityBySlug}
        announcementMetadataBySlug={announcementMetadataBySlug}
        bundles={bundles}
        bundlesByGroupSlug={bundlesByGroupSlug}
        isShopLoading={shopState.status === 'loading'}
        isShopLoadingMore={
          shopState.status === 'loaded' && shopState.loadingMore
        }
        hasMoreShopProducts={
          shopState.status === 'loaded' &&
          shopState.source === 'live' &&
          shopState.hasMore
        }
        onRequestNextShopPage={requestNextShopPage}
        page={route.page === 'catalog' ? route.pageNumber : 1}
        onPageChange={(pageNumber) => {
          window.location.hash =
            pageNumber === 1 ? '#/' : `#/page/${pageNumber}`
        }}
      />
    )
  })()

  return (
    <div className="app-shell">
      <SiteHeader catalog={catalog} />
      {shopState.status === 'loaded' && shopState.source === 'cache' && (
        <div className="data-notice warning-notice" role="status">
          <strong>Cached shop data</strong>
          <span>
            Live availability could not be reached. Showing the snapshot from{' '}
            {shopState.cachedAt
              ? formatTimestamp(shopState.cachedAt)
              : 'an unknown time'}
            .
            {shopState.snapshotError
              ? ' The deployment snapshot was unavailable, so no cached products are present.'
              : ''}
          </span>
        </div>
      )}
      {shopState.status === 'error' && (
        <div className="data-notice error-notice" role="alert">
          <strong>Shop availability unavailable</strong>
          <span>{shopState.message}</span>
        </div>
      )}
      {shopState.status === 'loaded' && shopState.loadMoreError && (
        <div className="data-notice error-notice" role="alert">
          <strong>More shop products unavailable</strong>
          <span>{shopState.loadMoreError}</span>
        </div>
      )}
      {announcementsState.status === 'error' && (
        <div className="data-notice error-notice" role="alert">
          <strong>Announcement dates unavailable</strong>
          <span>{announcementsState.message}</span>
        </div>
      )}
      <main>{mainContent}</main>
      <SiteFooter />
    </div>
  )
}

export default App
