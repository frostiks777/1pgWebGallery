export interface Photo {
  name: string;
  path: string;
  size: number;
  lastModified: string;
  mimeType: string;
  /** Path to a companion video (same filename stem) if one was found alongside this photo. Powers the hover/open trailer preview. */
  videoPath?: string;
  /**
   * Client-side derived crop focus for grid tiles (0..1 per axis), merged in
   * from /api/focus (#143). Absent = fall back to the static `--thumb-focus`
   * shift from #142.
   */
  focus?: [number, number];
}

export type CollageLayout = 
  | 'masonry' 
  | 'bento' 
  | 'honeycomb' 
  | 'wave'
  | 'minimalism'
  | 'album'
  | 'justified'
  | 'editorial';

export interface GalleryProps {
  photos: Photo[];
  layout: CollageLayout;
  onPhotoClick: (photo: Photo, index: number) => void;
}

export interface LightboxProps {
  photos: Photo[];
  currentIndex: number;
  isOpen: boolean;
  onClose: () => void;
}
