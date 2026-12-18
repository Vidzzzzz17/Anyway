package app.substrate.anyway.preview;

import android.app.*;
import android.appwidget.*;
import android.content.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.concurrent.atomic.AtomicReference;

public class WidgetSmoke extends Instrumentation {
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    private static View find(View root,String description) {
        if(description.contentEquals(root.getContentDescription()==null?"":root.getContentDescription()))return root;
        if(root instanceof ViewGroup)for(int i=0;i<((ViewGroup)root).getChildCount();i++){
            View found=find(((ViewGroup)root).getChildAt(i),description); if(found!=null)return found;
        }
        return null;
    }
    @Override public void onStart(){
        Bundle result=new Bundle(); AppWidgetHost host=null; int id=-1;
        try{
            MainActivity.AiSnapshot snap=new MainActivity.AiSnapshot(1L,null,"a","b");
            if(!snap.matches(1L,null,"a","b")||snap.matches(2L,null,"a","b")||snap.matches(1L,"x","a","b")||snap.matches(1L,null,"a","edited"))throw new AssertionError("AI stale draft guard");
            Context ctx=getTargetContext(); AppWidgetManager manager=AppWidgetManager.getInstance(ctx);
            ComponentName provider=new ComponentName(ctx.getPackageName(),ctx.getPackageName()+".ScratchWidget");
            Activity activity=startActivitySync(new Intent(Intent.ACTION_MAIN).setClassName(ctx.getPackageName(),ctx.getPackageName()+".MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(()->{
                EditText field=(EditText)find(activity.getWindow().getDecorView(),"Document title");
                if(field==null)throw new AssertionError("Title field missing");
                field.setText("dirty widget draft");
            });
            host=new AppWidgetHost(ctx,596); id=host.allocateAppWidgetId();
            if(!manager.bindAppWidgetIdIfAllowed(id,provider)){
                int bindId=id;
                runOnMainSync(()->activity.startActivityForResult(
                    new Intent(AppWidgetManager.ACTION_APPWIDGET_BIND).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID,bindId)
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_PROVIDER,provider),99));
                boolean confirmed=false;
                for(int attempt=0;attempt<40;attempt++){
                    android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
                    if(root!=null){
                        for(String label:new String[]{"Create","Add","Add widget","Create widget","Allow"}){
                            for(var node:root.findAccessibilityNodeInfosByText(label)){
                                if(label.contentEquals(node.getText())&&node.isClickable()&&node.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)){confirmed=true;break;}
                            }
                            if(confirmed)break;
                        }
                    }
                    if(confirmed)break;SystemClock.sleep(200);
                }
                if(!confirmed)throw new AssertionError("Disposable emulator widget bind dialog not confirmed");
                for(int attempt=0;attempt<30&&manager.getAppWidgetInfo(id)==null;attempt++)SystemClock.sleep(200);
            }
            AppWidgetProviderInfo info=manager.getAppWidgetInfo(id);
            if(info==null||!provider.equals(info.provider))throw new AssertionError("Provider missing");
            AppWidgetHost finalHost=host; int widgetId=id;
            AtomicReference<AppWidgetHostView> view=new AtomicReference<>();
            runOnMainSync(()->{
                finalHost.startListening(); AppWidgetHostView attached=finalHost.createView(activity,widgetId,info);
                activity.addContentView(attached,new ViewGroup.LayoutParams(480,200));view.set(attached);
            });
            new ScratchWidget().onUpdate(ctx,manager,new int[]{id});
            Button button=null;
            for(int attempt=0;attempt<30;attempt++){
                waitForIdleSync();
                AtomicReference<Button> candidate=new AtomicReference<>();
                runOnMainSync(()->{
                    int resource=ctx.getResources().getIdentifier("new_scratch","id",ctx.getPackageName());
                    View child=view.get().findViewById(resource);
                    if(child instanceof Button && child.hasOnClickListeners())candidate.set((Button)child);
                });
                button=candidate.get(); if(button!=null)break; SystemClock.sleep(200);
            }
            if(button==null)throw new AssertionError("Bound RemoteViews update did not install click handler");
            Button target=button;
            AtomicReference<Boolean> clicked=new AtomicReference<>(false);
            runOnMainSync(()->clicked.set(target.performClick()));
            if(!clicked.get())throw new AssertionError("Widget has no click handler");
            boolean discarded=false;
            for(int attempt=0;attempt<30;attempt++){
                android.view.accessibility.AccessibilityNodeInfo root=getUiAutomation().getRootInActiveWindow();
                if(root!=null){
                    var matches=root.findAccessibilityNodeInfosByText("Discard");
                    for(var node:matches)if(node.getText()!=null&&"Discard".equalsIgnoreCase(node.getText().toString())&&node.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK)){discarded=true;break;}
                }
                if(discarded)break; SystemClock.sleep(200);
            }
            if(!discarded)throw new AssertionError("Widget action did not prompt before discard: action="+activity.getIntent().getAction()+" active="+getUiAutomation().getRootInActiveWindow());
            SystemClock.sleep(500);
            AtomicReference<Boolean> ok=new AtomicReference<>(false);
            runOnMainSync(()->{
                View field=find(activity.getWindow().getDecorView(),"Document title");
                ok.set(field instanceof EditText && ((EditText)field).getText().length()==0);
            });
            if(!ok.get())throw new AssertionError("New scratch did not open");
            result.putString("stream","\nWIDGET_HOST_SMOKE_OK\n"); finish(Activity.RESULT_OK,result);
        }catch(Throwable error){result.putString("stream","\nWIDGET_HOST_SMOKE_FAILED "+error+"\n");finish(Activity.RESULT_CANCELED,result);}
        finally{if(host!=null){host.stopListening();if(id>=0)host.deleteAppWidgetId(id);}}
    }
}
