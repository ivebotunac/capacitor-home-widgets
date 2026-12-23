package com.example.homewidgets.widgets;

import ai.techprimo.homewidgets.HomeWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;
import org.json.JSONObject;
import com.example.homewidgets.R;

public class ExampleWidget extends HomeWidgetProvider {

    @Override
    protected RemoteViews render(Context context, JSONObject snapshot, int widthDp, int heightDp) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.example_widget);
        views.setTextViewText(R.id.example_title, snapshot == null ? "Home Widgets" : snapshot.optString("title"));
        views.setTextViewText(R.id.example_text, snapshot == null ? "Open the app" : snapshot.optString("text"));
        views.setOnClickPendingIntent(R.id.example_root, open(context, null));
        return views;
    }
}
