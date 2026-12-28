/**
 * Realistic sample datasets for instant one-click testing in the browser.
 * All data is fictional.
 */

export const SAMPLE_CSV = `\uFEFF  Customer ID ,  Full Name  , Email Address ,  City  ,  Order Date ,  Total Amount , Notes 
1001,  “Alice”   Johnson ,  ALICE.JOHNSON@example.com ,  new   york , 12/05/2025 , "$1,250.50" , "Priority, leave at\nfront desk"
1002,   bob  smith  , bob.smith@example.com ,  san francisco , 2025/12/06 ,  $49.00 ,  Gift   wrap 
, , , , , , 
1001,  “Alice”   Johnson ,  ALICE.JOHNSON@example.com ,  new   york , 12/05/2025 , "$1,250.50" , "Priority, leave at\nfront desk"
1003, Claire\u00A0Lee , claire.lee@example.com , AUSTIN , "Dec 7, 2025" , "€890.25" , "Called ""twice"" re: invoice"
1004,  David   O’Neil , david.oneil@example.com ,  seattle , 08-Dec-2025 , ($120.00) , Refund issued
1005,   Elena Garcia , elena.garcia@example.com ,  chicago , 2025-12-09 , "2,100" , Regular customer
   ,  ,  ,  ,  ,  ,  
1003, Claire Lee , claire.lee@example.com , Austin , 2025-12-07 , 890.25 , Duplicate ID check
1006, Frank   Miller ,  FRANK.M@example.com ,  BOSTON , 12/10/2025 , "$340.75" , "VIP, free shipping"
`;

export const SAMPLE_FINANCE_CSV = `\uFEFF  Order ID ,  Customer Name , Email , Phone , Postal , Order Date , Amount , Note
1234567890123456,  Nguyễn  Minh Châu , chau.nguyen@example.vn , 0901234567 , 00501 , 12/28/2026 , "$1,250.50" ,  VIP  delivery
9876543210987654,  Trần Quốc   Bảo , bao.tran@example.vn , 0912345678 , 02108 , "Dec 5, 2026" , "(1,250.00)" , Refund processed
2345678901234567,  “José”  García , jose.garcia@example.es , +34 612 345 678 , 08001 , 2026/11/19 , "€149.25" ,  pending (250)
, , , , , , ,
3456789012345678, François\u00A0Müller , bad-email@ , 0987654321 , 01234 , 2026-13-45 , "($250)" , Test card 4111-1111-1111-4242
1234567890123456,  Nguyễn  Minh Châu , chau.nguyen@example.vn , 0901234567 , 00501 , 12/28/2026 , "$1,250.50" ,  VIP  delivery
4567890123456789,  Lê  Thảo Vy , vy.le@example.vn , 0933456789 , 00901 , 12/09/2026 , "₫375,000" , TidyData Pro order
5678901234567890,  Emma   Watson , emma.w@example.co.uk , +44 7700 900123 , 07030 , "Dec 14, 2026" , "£99.50" , Normal invoice
`;

export const SAMPLE_JSON = JSON.stringify(
  [
    {
      userId: 'u_01',
      'Full Name': '  Maya   Patel  ',
      contact: {
        email: 'MAYA.PATEL@example.com',
        location: {
          city: '  denver ',
          state: 'CO',
        },
      },
      subscription: {
        plan: 'pro',
        mrr: '$19.00',
        active: true,
      },
      joinedAt: '01/15/2025',
      tags: ['analytics', 'founder'],
    },
    {
      userId: 'u_02',
      'Full Name': 'Noah\u00A0Kim',
      contact: {
        email: 'noah.kim@example.com',
        location: {
          city: 'PORTLAND',
          state: 'OR',
        },
      },
      subscription: {
        plan: 'free',
        mrr: '$0.00',
        active: true,
      },
      joinedAt: 'Feb 2, 2025',
      tags: ['ops'],
    },
    {
      userId: 'u_01',
      'Full Name': '  Maya   Patel  ',
      contact: {
        email: 'MAYA.PATEL@example.com',
        location: {
          city: '  denver ',
          state: 'CO',
        },
      },
      subscription: {
        plan: 'pro',
        mrr: '$19.00',
        active: true,
      },
      joinedAt: '01/15/2025',
      tags: ['analytics', 'founder'],
    },
    {
      userId: 'u_03',
      'Full Name': '  “Liam”   Brooks',
      contact: {
        email: 'liam.brooks@example.com',
        location: {
          city: 'miami',
          state: 'FL',
        },
      },
      subscription: {
        plan: 'pro',
        mrr: '$1,200.50',
        active: false,
      },
      joinedAt: '2025/03/11',
      tags: ['agency', 'csv'],
    },
    {},
    {
      userId: 'u_04',
      'Full Name': 'Sofia Alvarez',
      contact: {
        email: 'sofia.alvarez@example.com',
        location: {
          city: 'new york',
          state: 'NY',
        },
      },
      subscription: {
        plan: 'team',
        mrr: '$149.00',
        active: true,
      },
      joinedAt: '2025-04-04',
      tags: ['data', 'sql'],
    },
  ],
  null,
  2
);
