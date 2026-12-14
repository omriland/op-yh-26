import type { Decorator } from '@storybook/react-vite'
import { NewerVersionAnnounced } from './NewerVersionAnnounced'

export const withNewVersionAvailable: Decorator = (Story) => (
  <NewerVersionAnnounced>
    <Story />
  </NewerVersionAnnounced>
)
