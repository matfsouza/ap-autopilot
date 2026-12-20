import { addDays, toLocalDate, type LocalDate } from "@ap/domain";

/** A clock the seed moves by hand so past invoices get believable timestamps. */
export class SeedClock {
  #at: Date;

  constructor(private readonly real: Date) {
    this.#at = real;
  }

  readonly now = () => new Date(this.#at);

  get today(): LocalDate {
    return toLocalDate(this.real);
  }

  /** Moves to `daysAgo` days before today at hh:mm São Paulo time. */
  at(daysAgo: number, hhmm: string) {
    const date = addDays(this.today, -daysAgo);
    this.#at = new Date(`${date}T${hhmm}:00-03:00`);
  }

  later(minutes: number) {
    this.#at = new Date(this.#at.getTime() + minutes * 60_000);
  }

  backToNow() {
    this.#at = new Date();
  }
}
