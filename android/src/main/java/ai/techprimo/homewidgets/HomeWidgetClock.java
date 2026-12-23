package ai.techprimo.homewidgets;

import java.time.LocalDate;
import java.time.ZonedDateTime;

/** When a widget is next due for a redraw with no app running. */
public final class HomeWidgetClock {

    private HomeWidgetClock() {}

    /** The next of the given hours of the day, or the next midnight, whichever comes first. */
    public static ZonedDateTime next(ZonedDateTime now, int[] hours) {
        LocalDate today = now.toLocalDate();
        ZonedDateTime next = today.plusDays(1).atStartOfDay(now.getZone());
        for (int hour : hours) {
            ZonedDateTime at = today.atTime(hour, 0).atZone(now.getZone());
            if (at.isAfter(now) && at.isBefore(next)) next = at;
        }
        return next;
    }
}
