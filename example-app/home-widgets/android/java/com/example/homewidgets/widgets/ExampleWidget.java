package com.example.homewidgets.widgets;

import ai.techprimo.homewidgets.HomeWidgetAction;
import ai.techprimo.homewidgets.HomeWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import java.util.Collections;
import org.json.JSONObject;
import com.example.homewidgets.R;

public class ExampleWidget extends HomeWidgetProvider {

    @Override
    protected RemoteViews render(Context context, int widgetId, JSONObject snapshot, int widthDp, int heightDp) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.example_widget);
        views.setTextViewText(R.id.example_title, snapshot == null ? "Home Widgets" : snapshot.optString("title", "Home Widgets"));
        views.setTextViewText(R.id.example_text, snapshot == null ? "Open the app" : snapshot.optString("text", "Open the app"));
        views.setOnClickPendingIntent(R.id.example_root, open(context, null));
        // Kept for the app, which stays closed; it reads them with HomeWidgets.getActions()
        views.setTextViewText(R.id.example_tap, "Tap (" + taps(context, snapshot) + ")");
        // Your id of what the widget shows; the tap carries it
        String item = snapshot == null ? "" : snapshot.optString("item");
        views.setOnClickPendingIntent(R.id.example_tap, action(context, "tap", new JSONObject(Collections.singletonMap("item", item))));
        return views;
    }

    // What the app has counted, and the taps that wait without those it names as counted
    private static int taps(Context context, JSONObject snapshot) {
        int taps = snapshot == null ? 0 : snapshot.optInt("taps");
        String applied = snapshot == null ? "" : snapshot.optString("applied");
        for (HomeWidgetAction action : actions(context)) if (!applied.contains(action.id)) taps++;
        return taps;
    }
}
