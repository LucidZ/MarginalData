import { useState } from "react";
import type { PhotoTarget } from "./types";
import { streetViewUrl } from "./streetview";

interface Props {
  target: PhotoTarget;
  onClose: () => void;
}

// One named window: a second person-drop replaces the first popup instead of opening another
const WINDOW = "bbn-streetview";
// Phones and tablets get a plain new tab (popup windows aren't a thing there)
const touch = () => window.matchMedia("(pointer: coarse), (max-width: 760px)").matches;

export default function StreetViewPanel({ target, onClose }: Props) {
  const { lat, lng, bearing } = target;
  const url = streetViewUrl(lat, lng, bearing);
  // The spot the popup was last opened on: the "is open" line belongs to that spot only
  const [opened, setOpened] = useState<string | null>(null);
  const tab = touch();
  const open = (e: React.MouseEvent) => {
    if (tab) return;
    const w = window.open(url, WINDOW, "popup,width=1000,height=720");
    if (!w) return; // blocked: let the link open it as a tab
    e.preventDefault();
    w.focus();
    setOpened(url);
  };
  return (
    <div className="bbn-photo">
      <div className="bbn-photo-head">
        <b>{target.title}</b>
        <button className="bbn-photo-close" onClick={onClose} aria-label="Close">×</button>
      </div>
      <div className="bbn-photo-ctl">
        <a href={url} target={tab ? "_blank" : WINDOW} rel="noopener noreferrer" onClick={open}>
          Open in Google Street View ↗
        </a>
      </div>
      <div className="bbn-photo-note">
        {tab
          ? "Opens in a new tab."
          : opened === url
            ? "Street View is open in another window."
            : "Opens in a new window. Close it to come back here."}
      </div>
    </div>
  );
}
