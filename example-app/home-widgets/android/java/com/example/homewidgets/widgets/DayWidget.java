package com.example.homewidgets.widgets;

import ai.techprimo.homewidgets.HomeWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import com.example.homewidgets.R;
import java.time.LocalDate;
import org.json.JSONObject;

public class DayWidget extends HomeWidgetProvider {

    @Override
    protected RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp) {
        // What was done belongs to its day, so the redraw at midnight starts at 0
        boolean today = snapshot != null && LocalDate.now().toString().equals(snapshot.optString("day"));
        int done = today ? snapshot.optInt("done") : 0;
        String chosen = choice(context, widgetId);
        int goal = chosen != null ? Integer.parseInt(chosen) : snapshot == null ? 3 : snapshot.optInt("goal", 3);

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.day_widget);
        views.setTextViewText(R.id.day_text, done + " of " + goal);
        views.setOnClickPendingIntent(R.id.day_root, open(context, "myapp://day"));
        return views;
    }
}
