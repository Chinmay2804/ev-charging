import type {Request,Response,NextFunction} from 'express'; import jwt from 'jsonwebtoken'; import {config} from '../lib/config.js';
export type Role='SUPER_ADMIN'|'NETWORK_OPERATOR'|'STATION_MANAGER'|'CUSTOMER'|'STATION_API_CLIENT';
declare global { namespace Express { interface Request { actor?:{id:string;tenantId:string|null;role:Role} } } }
export function authenticate(req:Request,res:Response,next:NextFunction){const h=req.header('authorization');if(!h?.startsWith('Bearer '))return res.status(401).json({error:'Bearer token required'});try{req.actor=jwt.verify(h.slice(7),config.jwtSecret) as Express.Request['actor'];next();}catch{return res.status(401).json({error:'Invalid or expired token'});}}
export function allow(...roles:Role[]){return(req:Request,res:Response,next:NextFunction)=>{if(!req.actor||!roles.includes(req.actor.role))return res.status(403).json({error:'Insufficient permissions'});next();};}
