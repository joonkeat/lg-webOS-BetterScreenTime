var vm=require('vm'),fs=require('fs'),path=require('path');
var dir=path.join(__dirname,'..','app','js','q');var ctx={console:console,Math:Math};ctx.globalThis=ctx;vm.createContext(ctx);
['util.js','svg.js','maths.js','english.js','science.js','general.js','logic.js','engine.js'].forEach(function(f){vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx);});
var age=+process.argv[2], n=+process.argv[3]||25;
var q=ctx.QT.createQuiz({age:age,random:ctx.QT.seeded(age*7+1)});
for(var i=0;i<n;i++){var x=q.next();console.log('['+x.skill+'] '+x.prompt.slice(0,110)+(x.picture?' [pic]':'')+'\n    -> '+x.options.map(function(o,j){return j===x.correctIndex?'*'+o+'*':o}).join(' | '));}
