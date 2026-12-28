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
