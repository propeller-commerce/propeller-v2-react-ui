'use client';
/** Client wrapper around the pure `OrderAttachments`: resolves `language` from `<PropellerProvider>`. */
import * as React from 'react';
import OrderAttachments, { type OrderAttachmentsProps } from './OrderAttachments';
import { useInfraProps } from '../composables/react/useInfraProps';

function OrderAttachmentsWithProvider(rawProps: OrderAttachmentsProps) {
  const props = useInfraProps(rawProps);
  return <OrderAttachments {...props} />;
}

export default OrderAttachmentsWithProvider;
export type { OrderAttachmentsProps };
