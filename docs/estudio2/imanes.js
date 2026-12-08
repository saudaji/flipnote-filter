'use strict';
function alinear(o,d,w,h,gesture){
  const box=Dibujo.geometry(o,d,w,h),others=d.objects.filter(a=>a.id!==o.id).map(a=>Dibujo.geometry(a,d,w,h));
  const guides=[],engaged=[];
  for(const [axis,dim,rad,field] of [['x',w,'rx','dx'],['y',h,'ry','dy']]){
    const candidates=[],center=box[axis],radius=box[rad],margin=dim*.035;
    const line=coord=>axis==='x'?[coord/dim,0,coord/dim,1]:[0,coord/dim,1,coord/dim];
    const add=(target,edge,kind,extra=[])=>{candidates.push({shift:target-center-edge,kind,lines:[line(target),...extra]});};
    add(dim/2,0,'centro');add(margin,-radius,'margen');add(dim-margin,radius,'margen');
    for(const b of others){
      add(b[axis],0,'eje');add(b[axis]-b[rad],-radius,'canto');add(b[axis]+b[rad],radius,'canto');
    }
    const ordered=others.filter(b=>b.rx<w*.45&&b.ry<h*.4).sort((a,b)=>a[axis]-b[axis]);
    for(let j=1;j<ordered.length;j++){
      const a=ordered[j-1],b=ordered[j],right=a[axis]+a[rad],left=b[axis]-b[rad],gap=left-right;
      if(gap<=0)continue;
      add((right+left)/2,0,'espacios',[line(right),line(left)]);
      add(b[axis]+b[rad]+gap,-radius,'espacios',[line(right),line(left)]);
      add(a[axis]-a[rad]-gap,radius,'espacios',[line(right),line(left)]);
    }
    const best=candidates.filter(a=>Math.abs(a.shift)<=6).sort((a,b)=>Math.abs(a.shift)-Math.abs(b.shift))[0];
    if(best){o[field]+=best.shift/dim;engaged.push(axis+best.kind);guides.push(...best.lines);}
  }
  const signature=engaged.join('-');if(signature&&gesture.snap!==signature&&gesture.touch)navigator.vibrate?.(9);
  gesture.snap=signature;gesture.guides=guides;
}
