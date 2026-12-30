import { FLOOR_PLAN } from "./space-photos";
import styles from "./space-extras.module.css";

/** Anchors on the Space page that other pages link to. */
export const FLOOR_PLAN_ID = "floor-plan";
export const AGREEMENTS_ID = "space-use-agreements";
export const ROOMS_ID = "rooms";

/** Quick links under the photos, so the long page is easy to move around. */
export function SpaceJumpLinks() {
  return (
    <nav className={styles.jump} aria-label="On this page">
      <a href={`#${ROOMS_ID}`}>Rooms and Prices</a>
      <a href={`#${FLOOR_PLAN_ID}`}>Floor Plan</a>
      <a href={`#${AGREEMENTS_ID}`}>Space Use Agreements</a>
    </nav>
  );
}

/**
 * The upstairs floor plan drawing from the old Space page, with a written
 * description for people who cannot see it. The room sizes in the
 * description were read off the drawing's measurements and rounded.
 */
export function SpaceFloorPlan() {
  return (
    <section id={FLOOR_PLAN_ID} className={styles.section} aria-labelledby="floor-plan-title">
      <h2 id="floor-plan-title" className={styles.sectionTitle}>
        Floor Plan
      </h2>
      <div className={styles.plan}>
        <figure className={styles.planFigure}>
          <a href={FLOOR_PLAN.large} className={styles.planLink}>
            {/* eslint-disable-next-line @next/next/no-img-element -- plain
                file at a fixed size; no image service needed */}
            <img
              src={FLOOR_PLAN.small}
              srcSet={`${FLOOR_PLAN.small} ${FLOOR_PLAN.smallWidth}w, ${FLOOR_PLAN.large} ${FLOOR_PLAN.largeWidth}w`}
              sizes="(min-width: 900px) 560px, 100vw"
              width={FLOOR_PLAN.smallWidth}
              height={FLOOR_PLAN.smallHeight}
              alt="Floor plan of the second floor. The full description is next to the drawing."
              loading="lazy"
              decoding="async"
              className={styles.planImg}
            />
          </a>
          <figcaption className={styles.planCaption}>
            <a href={FLOOR_PLAN.large}>Open the Floor Plan Full Size</a>
          </figcaption>
        </figure>
        <div className={styles.planText}>
          <p>
            The second floor wraps around the top of the sanctuary, which is
            on the first floor below. Room sizes are rounded from the
            measurements on the drawing.
          </p>
          <h3>Along the Back</h3>
          <ul>
            <li>Art and Production Space, about 11 by 23 feet</li>
            <li>A small room with the printers and Cricut</li>
            <li>
              Classroom / Balcony, about 26 by 18 feet, looking out over the
              sanctuary
            </li>
            <li>Office, about 12 by 23 feet</li>
          </ul>
          <h3>Down the Sides</h3>
          <ul>
            <li>Left side: a hallway leading to a storage room</li>
            <li>
              Right side: the lounge, the stairs down to the church, and a
              second storage room
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

/**
 * The Space Use Agreements, word for word from the old Space page. Only the
 * two small headings that split the lists were added here.
 */
export function SpaceUseAgreements() {
  return (
    <section
      id={AGREEMENTS_ID}
      className={`${styles.section} ${styles.agreements}`}
      aria-labelledby="space-use-agreements-title"
    >
      <h2 id="space-use-agreements-title" className={styles.sectionTitle}>
        Space Use Agreements
      </h2>
      <div className={styles.prose}>
        <p>
          We are working together to create and share resources that can
          unlock the potential of our movements. As we use and share those
          resources, we all take collective responsibility for stewarding
          those resources to ensure that they continue to be available for our
          movements. Our movement organizations are using the space at Petworth
          United Methodist Church in partnership with the church&rsquo;s
          congregation and other community partners including SPACEs in
          Action.
        </p>
        <p>
          To help steward this space we ask that each organization using the
          space agree to the following space use agreements.
        </p>

        <h3>Everywhere in the Building</h3>
        <ul className={styles.list}>
          <li>
            Stay in the area assigned to your event and be mindful of how sound
            carries, especially in shared spaces. Most things said even at a
            normal speaking volume upstairs can be heard in the entryway, and
            anything said in the sanctuary is audible upstairs.
          </li>
          <li>
            When using shared spaces like the restrooms, be prepared to say a
            friendly hello to visitors with other groups or church community
            members.
          </li>
          <li>
            Please take note of any signs posted by the church caretakers and
            community, or any requests they make of you. If you have questions
            about a sign or request, ask your MIP coordinator.
          </li>
          <li>
            Look out for low banisters and smooth steps. If you&rsquo;re
            carrying anything, especially upstairs, get a spotter!
          </li>
          <li>
            Be gentle with original fixtures such as sliding doors, wood
            surfaces, and windows. This includes not forcing &ldquo;stuck&rdquo;
            fixtures, watching out for windows when moving items around and
            cleaning up any spills promptly and thoroughly.
          </li>
          <li>
            Please keep any crafts or art projects that have the potential to
            create a mess (i.e. painting) in the Art and Production space.
          </li>
          <li>
            When you&rsquo;re done with the space, please return any tables,
            chairs, props, or other materials to where you found them. Unless
            you&rsquo;ve made arrangements for storage at the MIP, please
            don&rsquo;t leave anything behind. Items left behind without a
            specific agreement might be donated, recycled or removed from the
            space.
          </li>
          <li>
            This space isn&rsquo;t staffed continuously, so it&rsquo;s likely
            that a Movement Infrastructure Project organizer is making a special
            trip to open the space and planning on leaving as soon as your event
            is over so please don&rsquo;t arrive earlier or stay past the agreed
            upon times.
          </li>
          <li>
            If anything is damaged, dirty or is not working, let us know so we
            can fix it for the next group.
          </li>
          <li>
            If you have questions or concerns, or anyone else using the space
            has concerns, reach out to your coordinator from the Movement
            Infrastructure Project.
          </li>
        </ul>

        <h3>On the Main Floor</h3>
        <p>
          The main floor of Petworth United Methodist Church is a space that MIP
          shares with PUMC, SPACEs in Action and other partners. Because this is
          a shared space we work with a more extensive set of agreements.
        </p>
        <ul className={styles.list}>
          <li>
            If your event is taking place on the main floor of the church, you
            are welcome to use the Church Hall space or Kitchen for meals and
            snacks. Please make sure to keep food and uncovered drinks out of
            the Sanctuary. Alcoholic beverages are never allowed on the main
            floor of the church.
          </li>
          <li>
            This space must be cleaned and returned to its original condition at
            the end of your event. This includes emptying trash and recycling,
            wiping down hard surfaces, sweeping hard floors and pews, and
            vacuuming carpets.
          </li>
          <li>
            Groups using the space are responsible for making sure that all of
            your people and belongings are out of the space at the end of your
            event, trash and recycling are in appropriate bins, and that
            furniture is returned to its original location.
          </li>
          <li>
            Movement Infrastructure Project organizers are responsible for
            sweeping floors, vacuuming carpets, wiping down hard surfaces and
            taking trash and recycling to dumpsters. But remember that these
            folks are volunteers so if you have capacity we invite you to offer
            to help.
          </li>
          <li>
            This is a house of worship that has a special religious and cultural
            significance for our partners at Petworth United Methodist Church.
            Please respect our partners at PUMC by showing respect for this
            space that means so much to them.
          </li>
        </ul>
      </div>
    </section>
  );
}
