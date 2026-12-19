// Input/output validation shared with the desktop edition. Model calls are accepted by the paired desktop only.
export const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
export const string={type:'string'}
export const choices=values=>({...string,enum:values})
export const list=(items,minItems,maxItems=minItems)=>({type:'array',items,minItems,maxItems})
export function generate(){throw Error('Use the paired desktop')}
