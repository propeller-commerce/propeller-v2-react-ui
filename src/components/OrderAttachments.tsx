/**
 * @rsc-safe — Pure display component. No React hooks, no event handlers, no
 * browser APIs, no context reads. Renders directly from props and can be
 * imported into a React Server Component without a 'use client' boundary.
 */
import * as React from 'react';
import type { MediaAttachment, Order } from '@propeller-commerce/propeller-sdk-v2';
import { getLabel, getLanguageString, resolveLanguageEntry } from '@propeller-commerce/propeller-v2-core-ui';
import { cn } from '../composables/shared/utils/cn';

export interface OrderAttachmentsProps {
  /** The order whose `media.attachments` are listed */
  order: Order;

  /** URL of the app route that checks the session and streams the file. */
  getDownloadUrl: (orderId: number, attachmentId: string | number, language: string) => string;

  /** Storefront language ('EN', 'NL', …) used for the attachment name. */
  language?: string;

  /** Keys: title, colName, colType, colDate, download, attachment, type_<TYPE>. */
  labels?: Record<string, string>;

  /** Additional CSS class for the root element */
  className?: string;
}

// Last path segment after decoding: Firebase encodes the object path (`o/orders%2F7%2Ffile.pdf`).
function fileNameFromUrl(url: string | undefined): string {
  if (!url) return '';
  let path = url.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the encoded path
  }
  return path.substring(path.lastIndexOf('/') + 1);
}

function formatDate(dateStr: string | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${d.getFullYear()}`;
}

/** Lists an order's attachments with a download link each; nothing when empty. */
function OrderAttachments(props: OrderAttachmentsProps) {
  const items: MediaAttachment[] = (props.order?.media?.attachments?.items || []).filter(
    (item) => item && item.id !== undefined && item.id !== null,
  );
  if (items.length === 0 || !props.order?.id) return null;
  const lang = props.language || 'NL';

  function attachmentName(item: MediaAttachment): string {
    return (
      getLanguageString(item.alt, lang)
      || getLanguageString(item.description, lang)
      || fileNameFromUrl(resolveLanguageEntry(item.attachments, lang)?.originalUrl)
      || getLabel(props.labels, 'attachment', 'Attachment')
    );
  }
  function attachmentType(item: MediaAttachment): string {
    if (!item.type) return '-';
    return getLabel(props.labels, `type_${item.type}`, item.type);
  }

  return (
    <div className={cn(`propeller-order-attachments space-y-4 ${props.className || ''}`)}>
      <h2 className="propeller-order-attachments__title text-xl font-semibold">
        {getLabel(props.labels, 'title', 'Attachments')}
      </h2>
      <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-sm">
        <table className="propeller-order-attachments__table w-full text-sm">
          <thead className="bg-muted/50 border-b border-border">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">
                {getLabel(props.labels, 'colName', 'Name')}
              </th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">
                {getLabel(props.labels, 'colType', 'Type')}
              </th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">
                {getLabel(props.labels, 'colDate', 'Date')}
              </th>
              <th className="px-4 py-3">
                <span className="sr-only">{getLabel(props.labels, 'download', 'Download')}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((item) => (
              <tr className="propeller-order-attachments__item" key={String(item.id)}>
                <td className="propeller-order-attachments__name px-4 py-3 font-medium text-foreground">
                  {attachmentName(item)}
                </td>
                <td className="propeller-order-attachments__type px-4 py-3 text-muted-foreground">
                  {attachmentType(item)}
                </td>
                <td className="propeller-order-attachments__date px-4 py-3 text-muted-foreground">
                  {formatDate(item.createdAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <a
                    className="propeller-order-attachments__link inline-flex items-center gap-1.5 text-primary hover:text-primary/80 font-medium hover:underline"
                    href={props.getDownloadUrl(props.order.id, item.id, lang)}
                    aria-label={`${getLabel(props.labels, 'download', 'Download')} ${attachmentName(item)}`}
                  >
                    <svg
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                        strokeWidth={2}
                      />
                    </svg>
                    {getLabel(props.labels, 'download', 'Download')}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default OrderAttachments;
