import type { Meta, StoryObj } from '@storybook/react-vite'
import { LicensePlate } from './LicensePlate'

const meta = {
  title: 'Primitives/LicensePlate',
  component: LicensePlate,
  args: { plate: '1234567' },
} satisfies Meta<typeof LicensePlate>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Small: Story = { args: { size: 'sm' } }
export const EightDigits: Story = { args: { plate: '12345678' } }
