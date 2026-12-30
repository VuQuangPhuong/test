package kyo.sacpin;
import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import android.app.*; import android.content.*; import android.os.*; import android.media.AudioManager;
import org.junit.*; import org.junit.runner.RunWith; import org.robolectric.*; import org.robolectric.android.controller.ServiceController; import org.robolectric.annotation.Config;
@RunWith(RobolectricTestRunner.class) @Config(manifest=Config.NONE, sdk=27)
public class RingTest {
  Context c=RuntimeEnvironment.application; ServiceController<AlarmService> sc;
  String item(int id,long at,int secs){return "{\"id\":"+id+",\"at\":"+at+",\"secs\":"+secs+",\"title\":\"T"+id+"\",\"body\":\"b\"}";}
  AlarmService start(){ assertNotNull("phải khởi động dịch vụ",shadowOf(RuntimeEnvironment.application).getNextStartedService()); sc=Robolectric.buildService(AlarmService.class,new Intent()).create().startCommand(0,1); return sc.get();}
  boolean vib(){return shadowOf((Vibrator)c.getSystemService(Context.VIBRATOR_SERVICE)).isVibrating();}
  String note(){Notification n=shadowOf(sc.get()).getLastForegroundNotification();return n==null?null:""+n.extras.get("android.title");}
  void pass(long ms)throws Exception{Thread.sleep(ms);shadowOf(Looper.getMainLooper()).idle(ms,java.util.concurrent.TimeUnit.MILLISECONDS);}
  int rings(){return Alarms.log(c).split("Đổ chuông",-1).length-1;}
  @After public void end(){AlarmService.live=null;System.out.println("---\n"+Alarms.log(c));}
  @Test public void serviceRingsAlone() throws Exception{
    shadowOf((Vibrator)c.getSystemService(Context.VIBRATOR_SERVICE)).setHasVibrator(true);
    long n=System.currentTimeMillis();Alarms.replaceAll(c,"["+item(1,n+700,30)+","+item(2,n+1600,300)+"]");start();
    assertTrue(note(),note().startsWith("Sẽ báo lúc"));assertFalse(vib());
    pass(800);assertEquals("T1",note());assertTrue(vib());assertEquals(1,rings());
    new AlarmReceiver().onReceive(c,new Intent());pass(10);assertEquals("không kêu hai lần",1,rings());
    Alarms.silence();pass(10);assertFalse(vib());assertTrue(note().startsWith("Sẽ báo lúc"));
    pass(900);assertEquals("T2",note());assertTrue(vib());assertEquals(2,rings());
    Alarms.replaceAll(c,"[]");Alarms.silence();pass(10);assertFalse(vib());assertTrue(shadowOf(sc.get()).isStoppedBySelf());assertNull(AlarmService.live);
  }
  @Test public void killedThenSystemAlarmOrReopen() throws Exception{
    long n=System.currentTimeMillis();Alarms.replaceAll(c,"["+item(2,n+300,300)+"]");start();
    sc.destroy();assertNull(AlarmService.live);Thread.sleep(400);
    new AlarmReceiver().onReceive(c,new Intent());start();assertEquals(1,rings());assertEquals("T2",note());
  }
  @Test public void reopenLateRings() throws Exception{
    long n=System.currentTimeMillis();Alarms.replaceAll(c,"["+item(1,n-600000,30)+","+item(2,n-300000,300)+"]");start();assertEquals(1,rings());assertEquals("T2",note());
    Alarms.silence();pass(10);assertEquals(1,rings());Alarms.refresh(c);assertNull("đã tắt thì mở lại không kêu nữa",AlarmService.live);
  }
  @Test public void timesOut() throws Exception{
    Alarms.replaceAll(c,"["+item(3,System.currentTimeMillis()-5,1)+"]");start();assertEquals(1,rings());pass(1100);assertFalse(vib());assertTrue(Alarms.log(c).contains("Hết giờ kêu"));
  }
  @Test public void systemAlarmsSet(){
    long n=System.currentTimeMillis();Alarms.replaceAll(c,"["+item(1,n+60000,30)+","+item(2,n+90000,300)+"]");AlarmManager m=c.getSystemService(AlarmManager.class);
    assertEquals(2,shadowOf(m).getScheduledAlarms().size());Alarms.replaceAll(c,"["+item(2,n+50000,300)+"]");assertEquals(1,shadowOf(m).getScheduledAlarms().size());
  }
}
