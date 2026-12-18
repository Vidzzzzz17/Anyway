package app.substrate.anyway.preview;
import android.app.PendingIntent;
import android.appwidget.*;
import android.content.*;
import android.widget.RemoteViews;

public class ScratchWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for(int id: ids) {
            Intent open = new Intent(context, MainActivity.class).setAction(MainActivity.NEW_SCRATCH)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent intent = PendingIntent.getActivity(context,id,open,PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            RemoteViews views = new RemoteViews(context.getPackageName(),R.layout.scratch_widget);
            views.setOnClickPendingIntent(R.id.new_scratch,intent);
            manager.updateAppWidget(id,views);
        }
    }
}
