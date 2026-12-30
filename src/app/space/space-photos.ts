/**
 * Photos of the building at 33 Grant Circle NW, brought over from the
 * Space page on the old Squarespace site in the same order. Each photo is
 * stored twice in public/site/space/: 360 pixels tall and 720 pixels tall
 * (for sharp screens). `w` is the width of the 360-pixel file; the larger
 * file is twice that, give or take a pixel.
 */
export interface SpacePhoto {
  /** File name without the height and extension. */
  file: string;
  /** Width of the 360-pixel-tall file. */
  w: number;
  alt: string;
}

export const SPACE_PHOTO_HEIGHT = 360;

export const SPACE_PHOTOS: SpacePhoto[] = [
  { file: "01-lounge", w: 480, alt: "The upstairs lounge: a couch and armchairs under wooden ceiling beams and string lights, with a wall sign that reads Another World Is Possible" },
  { file: "02-office", w: 480, alt: "The office: people working at a long wooden table beside a window, with framed art on the walls" },
  { file: "03-sanctuary-from-balcony", w: 540, alt: "The sanctuary seen from the balcony: rows of wooden pews on red carpet facing the pulpit, with stained glass windows along both walls" },
  { file: "04-stained-glass", w: 480, alt: "Close-up of a stained glass window with geometric and floral patterns in orange, blue and gold" },
  { file: "05-sanctuary-pulpit", w: 540, alt: "The front of the sanctuary: the pulpit, wooden chairs and microphone stands, with stained glass windows behind" },
  { file: "06-moving-a-pew", w: 480, alt: "Three volunteers moving a long wooden pew through an upstairs doorway" },
  { file: "07-upstairs-hallway", w: 480, alt: "An upstairs hallway with a long wooden bench, framed posters and a whiteboard at the far end" },
  { file: "08-hallway-bulletin-boards", w: 480, alt: "An upstairs hallway with bulletin boards covered in sticky notes, leading to open doorways" },
  { file: "09-damaged-ceiling", w: 480, alt: "An upstairs room with a hole in the ceiling plaster, tables, buckets and shelves of supplies" },
  { file: "10-painting-a-door-frame", w: 270, alt: "A volunteer standing on a chair to paint a door frame in a room being fixed up" },
  { file: "11-storage-room", w: 480, alt: "A storage room with shelves of cleaning supplies, stacked folding chairs and exposed ceiling beams" },
  { file: "12-art-room-doorway", w: 480, alt: "A doorway with a blue Art and Production Room sign, looking into a room with peeling paint, tables and a large bin" },
  { file: "13-classroom-pews", w: 485, alt: "Rows of tiered wooden pews, with a stool and a music stand on the floor in front" },
  { file: "14-sanctuary-pews", w: 540, alt: "The sanctuary: wooden pews facing the pulpit under hanging lamps and stained glass windows" },
  { file: "15-sanctuary-altar", w: 240, alt: "The sanctuary altar: a cross on a red backdrop, round windows above and pews in front" },
  { file: "16-sanctuary-rear", w: 513, alt: "Looking across the sanctuary pews toward a cross on the far wall, under hanging lamps" },
  { file: "17-sanctuary-choir", w: 540, alt: "The raised choir area of the sanctuary with a cross, draped cloth and stained glass windows" },
  { file: "18-sanctuary-choir-loft", w: 540, alt: "The wooden choir loft and pulpit, below tall stained glass windows" },
  { file: "19-building-from-grant-circle", w: 520, alt: "Petworth United Methodist Church seen from Grant Circle: a Gothic-style building with tall arched windows and a cross on the roof" },
  { file: "20-front-steps", w: 540, alt: "The church's front steps, with black handrails and small garden beds below tall arched stained glass windows" },
];

export function spacePhotoSrc(photo: SpacePhoto, height: 360 | 720): string {
  return `/site/space/${photo.file}-${height}.webp`;
}

/** The floor plan drawing, also from the old Space page. */
export const FLOOR_PLAN = {
  small: "/site/space/floor-plan-900.webp",
  smallWidth: 900,
  smallHeight: 873,
  large: "/site/space/floor-plan-2000.webp",
  largeWidth: 2000,
  largeHeight: 1940,
} as const;
