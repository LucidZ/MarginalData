import type { PhotoTarget } from "./types";
import { streetViewUrl } from "./streetview";

interface Props {
  target: PhotoTarget;
  onClose: () => void;
}

export default function StreetViewPanel({ target, onClose }: Props) {
  const { lat, lng, bearing } = target;
  return (
    <div className="bbn-photo">
      <div className="bbn-photo-head">
        <b>{target.title}</b>
        <button className="bbn-photo-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="bbn-photo-ctl">
        <a href={streetViewUrl(lat, lng, bearing)} target="_blank" rel="noopener noreferrer">
          Street View ↗
        </a>
      </div>
    </div>
  );
}
