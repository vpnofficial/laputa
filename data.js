'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fa = s => String(s).replace(/\d/g, n => '۰۱۲۳۴۵۶۷۸۹'[n]);
const dayKey = (date = new Date()) => [date.getFullYear(), date.getMonth()+1, date.getDate()].map(n => String(n).padStart(2,'0')).join('-');
const today = () => dayKey();
const localDate = iso => new Date(iso + 'T12:00:00');
function addDays(iso, n) {
  const d = localDate(iso);
  d.setDate(d.getDate()+n);
  return dayKey(d);
}
const weekdays = ['شنبه','یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه'];
const dayNo = iso => (localDate(iso).getDay()+1)%7;
const week = iso => Array.from({length:7}, (_,i)=>addDays(iso,i-dayNo(iso)));
// Reuse the Persian formatters across the weekly grid, habit cells and reports.
const persianDate = new Intl.DateTimeFormat('fa-IR',{calendar:'persian',year:'numeric',month:'long',day:'numeric'});
const persianDay = new Intl.DateTimeFormat('fa-IR',{calendar:'persian',day:'numeric'});
const dateText = iso => persianDate.format(localDate(iso));
const dateLong = iso => weekdays[dayNo(iso)] + '، ' + dateText(iso);
const dateNumber = iso => persianDay.format(localDate(iso));
const createId = () => Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const colors = ['#94a4ff','#62d6ae','#ffac7d','#d69af7','#65c6fa','#ff889d','#f1ce6d','#9ad577'];
const habitIcons = ['droplets','book-open','dumbbell','leaf','headphones','sunrise','footprints','heart','brain','coffee','laptop','moon','music','bike','pen-line','target'];
const storeKey = 'planner24.main.v1';
function initialData() {
  const day=today();
  const categories = ['کاری','شخصی','ورزش','یادگیری'].map((title,i)=>({id:'cat'+i,title,color:colors[i]}));
  const tasks = [
    ['پیاده‌روی صبحگاهی','07:30',2,true,0], ['بررسی ایمیل‌ها','09:00',0,true,0],
    ['طراحی صفحه اصلی سایت','11:00',0,false,0], ['مطالعه کتاب اثر مرکب','17:30',3,false,0], ['خرید برای خانه','19:00',1,false,0],
    ['جلسه با تیم طراحی','10:00',0,false,1],['تمرین زبان انگلیسی','16:30',3,false,1],['تماس با خانواده','18:00',1,false,2],
    ['مرور برنامه هفته','20:30',1,true,-1],['یوگای عصرگاهی','17:15',2,true,-1],['تکمیل گزارش پروژه','12:00',0,true,-2],['تمرین مکالمه','19:00',3,false,-2],['مرور یادداشت‌ها','16:00',3,true,-3]
  ].map(([title,time,c,done,delta])=>({id:createId(),title,time,category:categories[c].id,date:addDays(day,delta),done,sample:true}));
  const habits = [['نوشیدن آب',4,0,[0,1,2,3,5,6]],['مطالعه روزانه',3,1,[0,2,3,4,6]],['ورزش',2,2,[1,2,4,5]],['مدیتیشن',1,3,[1,3,4,6]]].map(([title,c,i,offsets])=>({id:createId(),title,color:colors[c],icon:habitIcons[i],dates:offsets.map(delta=>addDays(day,-delta)),sample:true}));
  return {theme:'light',name:'محسن',categories,tasks,habits,notes:[],projects:[]};
}
let db;
try { db = JSON.parse(localStorage.getItem(storeKey)); } catch {}
let stored = true;
function save(){
  try { localStorage.setItem(storeKey,JSON.stringify(db)); stored=true; window.Cloud?.changed(); }
  catch {stored=false;}
}
if(!db){db=initialData();save();}
db.projects ??= [];
document.documentElement.dataset.theme=db.theme;
const categoryOf = task => db.categories.find(c=>c.id===task.category);
const dayTasks = iso => db.tasks.filter(t=>t.date===iso).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'));
const dayDots = iso => [...new Set([...(window.Schedule?.dots(iso)||[]),...dayTasks(iso).map(t=>categoryOf(t)?.color||colors[0])])].slice(0,3);
const hasSample = () => [...db.tasks, ...db.habits].some(x=>x.sample);
const safeColor = value => colors.includes(value) ? value : colors[0];
