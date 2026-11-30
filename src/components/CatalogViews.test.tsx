import { useState } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  GroupAvailability,
  SecretLairGroup,
} from '../types/catalog'
import { CatalogList } from './CatalogViews'

const value = {
  total: 1,
  pricedCardCount: 1,
  cardCount: 1,
}

const groups = Array.from({ length: 31 }, (_, index) => {
  const number = index + 1
  return {
    slug: `drop-${number}`,
    title: `Drop ${number}`,
    cards: [{}],
    nonfoilValue: value,
    foilValue: value,
    nonfoilMarketValue: value,
    foilMarketValue: value,
    nonfoilBlendedValue: value,
    foilBlendedValue: value,
  } as SecretLairGroup
})

const availabilityBySlug = Object.fromEntries(
  groups.map((group) => [
    group.slug,
    {
      nonfoil: 'out-of-stock',
      foil: 'out-of-stock',
    } satisfies GroupAvailability,
  ]),
)

afterEach(cleanup)

describe('CatalogList pagination', () => {
  it('renders 30 products at a time and advances on demand', async () => {
    const user = userEvent.setup()
    const requestNextShopPage = vi.fn(async () => true)
    const Harness = () => {
      const [page, setPage] = useState(1)
      return (
        <CatalogList
          groups={groups}
          availabilityBySlug={availabilityBySlug}
          announcementMetadataBySlug={{}}
          bundles={[]}
          bundlesByGroupSlug={{}}
          isShopLoading={false}
          isShopLoadingMore={false}
          hasMoreShopProducts
          onRequestNextShopPage={requestNextShopPage}
          page={page}
          onPageChange={setPage}
        />
      )
    }

    render(<Harness />)

    expect(
      screen.getByRole('heading', { name: 'Drop 30' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Drop 31' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Next →' }))

    expect(requestNextShopPage).toHaveBeenCalledTimes(1)
    expect(
      screen.getByRole('heading', { name: 'Drop 31' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Drop 1' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Page 2 of 2/)).toBeInTheDocument()
  })
})
