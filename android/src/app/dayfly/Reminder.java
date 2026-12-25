package app.dayfly;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Calendar;

/** One quiet notification a day, at the hour the user chose. */
public class Reminder extends BroadcastReceiver {
  private static final String PREFS = "dayfly", HOUR = "sealHour", CHANNEL = "day_ready";

  static void schedule(Context c, int hour) {
    c.getSharedPreferences(PREFS, 0).edit().putInt(HOUR, hour).apply();
    AlarmManager am = c.getSystemService(AlarmManager.class);
    PendingIntent pi = PendingIntent.getBroadcast(c, 1, new Intent(c, Reminder.class),
        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    am.cancel(pi);
    if (hour < 0 || hour > 23) return;
    Calendar next = Calendar.getInstance();
    next.set(Calendar.HOUR_OF_DAY, hour);
    next.set(Calendar.MINUTE, 0);
    next.set(Calendar.SECOND, 0);
    if (next.getTimeInMillis() <= System.currentTimeMillis() + 60_000) next.add(Calendar.DATE, 1);
    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
  }

  @Override public void onReceive(Context c, Intent in) {
    int hour = c.getSharedPreferences(PREFS, 0).getInt(HOUR, -1);
    if (hour < 0) return;
    if (!Intent.ACTION_BOOT_COMPLETED.equals(in.getAction())) show(c);
    schedule(c, hour);
  }

  private static void show(Context c) {
    NotificationManager nm = c.getSystemService(NotificationManager.class);
    nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Your day is ready", NotificationManager.IMPORTANCE_DEFAULT));
    PendingIntent open = PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    nm.notify(1, new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_note)
        .setContentTitle("Your day is ready").setContentText("Take a look, then let it become a film.")
        .setContentIntent(open).setAutoCancel(true).build());
  }
}
