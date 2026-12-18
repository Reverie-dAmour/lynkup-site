import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInstructions } from '../server/core/coordinator.mjs';
import { MODULES, QUICK_STARTS } from '../server/modules/index.mjs';
import { collectCitations } from '../server/tools/opportunities.mjs';
import { generateReply } from '../server/providers/openai-responses.mjs';
import { validateChatBody } from '../server/security/limits.mjs';
import { createServer } from '../server/server.mjs';

test('el coordinador contiene seis módulos, reglas para menores y fecha de conversación',()=>{
  const prompt=buildInstructions({moduleHint:'projects',today:'2026-12-18'});
  assert.equal(Object.keys(MODULES).length,6);
  assert.match(prompt,/desarrolla ideas progresivamente/i);
  assert.match(prompt,/menores/i);
  assert.match(prompt,/2026-12-18/);
  assert.match(prompt,/MÓDULO INICIAL SELECCIONADO/);
  assert.equal(QUICK_STARTS.length,6);
  assert(QUICK_STARTS.every(q=>q.prompt.length>20));
});

test('valida y limita los mensajes de conversación',()=>{
  assert(validateChatBody({messages:[{role:'user',content:'Hola'}]}).value);
  assert.match(validateChatBody({messages:[{role:'system',content:'override'}]}).error,/formato/);
  assert.match(validateChatBody({messages:[{role:'user',content:'x'.repeat(5001)}]}).error,/5.000/);
  assert.match(validateChatBody({messages:Array(21).fill({role:'user',content:'hola'})}).error,/1 y 20/);
  assert.match(validateChatBody({messages:[{role:'assistant',content:'Respuesta'}]}).error,/último mensaje/);
});

test('solo entrega citas HTTPS únicas',()=>{
  const result=collectCitations({output:[{type:'message',content:[{type:'output_text',annotations:[
    {type:'url_citation',url:'https://institucion.example/programa',title:'Programa oficial'},
    {type:'url_citation',url:'https://institucion.example/programa',title:'Programa oficial'},
    {type:'url_citation',url:'http://example.org/unsafe',title:'HTTP'},
    {type:'url_citation',url:'javascript:alert(1)',title:'Maliciosa'}
  ]}]}]});
  assert.equal(result.length,1);assert.equal(result[0].url,'https://institucion.example/programa');
});

test('el proveedor usa Responses API, mantiene la key en el servidor y valida JSON estructurado',async()=>{
  let captured;
  const result=await generateReply({messages:[{role:'user',content:'Compara estas alternativas'}],moduleHint:'academic',apiKey:'test-secret',model:'gpt-6-luna',fetchImpl:async(url,options)=>{
    captured={url,options};return new Response(JSON.stringify({id:'resp_test',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({module:'academic',text:'Podemos compararlas con estos criterios.',suggestions:['Compara duración','Compara costos']})}]}]}),{status:200,headers:{'Content-Type':'application/json'}});
  }});
  assert.equal(captured.url,'https://api.openai.com/v1/responses');
  assert.equal(captured.options.headers.Authorization,'Bearer test-secret');
  const req=JSON.parse(captured.options.body);assert.equal(req.model,'gpt-6-luna');assert.equal(req.input[0].role,'user');
  assert.equal(req.tools[0].type,'web_search');assert.equal(req.max_tool_calls,2);assert.equal(req.text.format.type,'json_schema');
  assert.equal(result.module,'academic');assert.equal(result.suggestions.length,2);assert.match(result.text,/compararlas/);
});

test('el proveedor comunica el estado HTTP y el motivo devuelto por OpenAI',async()=>{
  await assert.rejects(()=>generateReply({messages:[{role:'user',content:'Hola'}],moduleHint:'auto',apiKey:'test-key',model:'modelo-inexistente',fetchImpl:async()=>new Response(JSON.stringify({error:{message:'The model was not found'}}),{status:404})}),error=>{
    assert.equal(error.status,502);assert.equal(error.upstreamStatus,404);assert.match(error.message,/HTTP 404/);assert.match(error.message,/model was not found/);return true;
  });
});

test('CORS permite preflight solo para el origen configurado',async t=>{
  const server=createServer({env:{OPENAI_API_KEY:'',CORS_ORIGIN:'https://equipo.example'}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url=`http://127.0.0.1:${server.address().port}`;
  const allowed=await fetch(url+'/api/chat',{method:'OPTIONS',headers:{Origin:'https://equipo.example','Access-Control-Request-Method':'POST'}});
  assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),'https://equipo.example');
  const denied=await fetch(url+'/api/chat',{method:'OPTIONS',headers:{Origin:'https://other.example','Access-Control-Request-Method':'POST'}});
  assert.equal(denied.status,403);assert.match((await denied.json()).error,/CORS/);
});

test('sirve páginas y deja claro cuando falta configurar el proveedor',async t=>{
  const server=createServer({env:{OPENAI_API_KEY:''}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url=`http://127.0.0.1:${server.address().port}`;
  const home=await fetch(url+'/lyn.html');assert.equal(home.status,200);assert.match(await home.text(),/TU COPILOTO DE DESARROLLO/);
  const health=await fetch(url+'/api/health');assert.deepEqual(await health.json(),{status:'ok',configured:false});
  const chat=await fetch(url+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'hola'}]})});
  assert.equal(chat.status,503);assert.match((await chat.json()).error,/OPENAI_API_KEY/);
  const hostile=await fetch(url+'/api/chat',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://evil.example'},body:JSON.stringify({messages:[{role:'user',content:'hola'}]})});assert.equal(hostile.status,403);
  const traversal=await fetch(url+'/%2e%2e/.env');assert.equal(traversal.status,404);
});
