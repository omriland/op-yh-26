import type { Meta, StoryObj } from '@storybook/react-vite'
import { CarLogo } from './CarLogo'

const meta = {
  title: 'Features/Events/CarLogo',
  component: CarLogo,
  args: { slug: 'toyota' },
} satisfies Meta<typeof CarLogo>

export default meta
type Story = StoryObj<typeof meta>

export const Toyota: Story = {}
export const Mazda: Story = { args: { slug: 'mazda' } }
export const UnknownBrandShowsNothing: Story = { args: { slug: 'no-such-brand' } }
export const NoSlugShowsNothing: Story = { args: { slug: null } }
