import type { Meta, StoryObj } from '@storybook/react';
import type { Order } from '@propeller-commerce/propeller-sdk-v2';
import OrderAttachments from './OrderAttachments';
import { withMaxWidth } from '../__mocks__/decorators';

/** OrderAttachments lists the files attached to an order. Pure display component. */
const meta: Meta<typeof OrderAttachments> = {
  title: 'Order/OrderAttachments',
  component: OrderAttachments,
  decorators: [withMaxWidth(560)],
  tags: ['autodocs'],
};
export default meta;

type Story = StoryObj<typeof OrderAttachments>;

const order = {
  id: 1001,
  media: {
    attachments: {
      items: [
        {
          id: 'inv-1',
          type: 'INVOICE',
          createdAt: '2026-03-04T10:00:00Z',
          alt: [{ language: 'EN', value: 'Invoice 1001' }],
          description: [],
          tags: [],
          attachments: [{ language: 'en', originalUrl: 'https://example.com/invoice.pdf', mimeType: 'application/pdf' }],
        },
      ],
    },
  },
} as unknown as Order;

/** Default — one invoice. */
export const Default: Story = {
  args: { order, language: 'EN', getDownloadUrl: (orderId, id) => `/api/orders/${orderId}/attachments/${id}` },
};
