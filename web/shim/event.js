const handlers=new Map()
export async function listen(name,handler){
 if(!handlers.has(name))handlers.set(name,new Set())
 handlers.get(name).add(handler)
 return ()=>handlers.get(name).delete(handler)
}
export async function emit(name,payload){for(const h of handlers.get(name)||[])h({payload})}
