package ru.mashina.mobile;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

public final class QuickWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.quick_widget);
        int[] buttons = {R.id.fuel, R.id.expense, R.id.odometer};
        String[] actions = {"fuel", "expense", "odometer"};
        for (int i = 0; i < buttons.length; i++) {
            Intent intent = new Intent(context, MainActivity.class).setAction(actions[i]);
            view.setOnClickPendingIntent(buttons[i], PendingIntent.getActivity(
                    context, i, intent, PendingIntent.FLAG_IMMUTABLE));
        }
        manager.updateAppWidget(ids, view);
    }
}
