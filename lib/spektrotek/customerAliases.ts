import { cosmoPool } from '@/lib/db';
export async function customerAliases(): Promise<{ SourceID:number;TargetID:number }[]> {
 const pool=await cosmoPool;
 await pool.request().query(`CREATE TABLE IF NOT EXISTS SktCustomerAlias (SourceID INT PRIMARY KEY,TargetID INT NOT NULL,Snapshot LONGTEXT NOT NULL,MergedAt DATETIME DEFAULT CURRENT_TIMESTAMP)`);
 return (await pool.request().query('SELECT SourceID,TargetID FROM SktCustomerAlias')).recordset;
}
export async function resolveCustomerId(id:number) {
 const aliases=await customerAliases();const visited=new Set<number>();
 while(aliases.some(a=>Number(a.SourceID)===id)){if(visited.has(id))throw new Error('Firma bağlantısı döngüsel.');visited.add(id);id=Number(aliases.find(a=>Number(a.SourceID)===id)!.TargetID);}
 return id;
}
