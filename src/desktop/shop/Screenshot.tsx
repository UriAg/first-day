/** A picture that somebody took of the store: a page of it, inside a phone or a browser. */
import type { Attachment } from '../../chapters/solid';
import { ShopPage } from './ShopPage';
import './shop.css';

export function Screenshot({
  file: { device = 'phone', address, notice, view },
}: {
  file: Attachment;
}) {
  return (
    <div className={`shot shot--${device}`}>
      {device === 'phone' && (
        <p className="shot__status">
          <span>21:47</span>
          <svg viewBox="0 0 44 12">
            <path d="M1 11h2V8H1zM5 11h2V6H5zM9 11h2V4H9zM13 11h2V1h-2z" />
            <rect x="24" y="1.5" width="16" height="9" rx="2.5" fill="none" stroke="currentColor" />
            <rect x="26" y="3.5" width="9" height="5" rx="1" />
          </svg>
        </p>
      )}
      {notice && <p className="shot__notice">{notice}</p>}
      <p className="shot__address">{address}</p>
      <div className="shot__page">
        <ShopPage view={view} />
      </div>
    </div>
  );
}
